"""Live progress: the runner publishes each status change; progress streams listen.

Whiteboards use the same broker class for their own live changes (app/services/drawing.py).

The runner works in a thread and the streams on the event loop, so publishing hands each
event to the listener's loop. This only reaches streams in the same process, so streams
also re-read the database every few seconds.
"""

import asyncio
import threading
import uuid
from collections import defaultdict


class ProgressBroker:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._listeners: dict[uuid.UUID, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = (
            defaultdict(set)
        )

    def subscribe(self, source_id: uuid.UUID) -> asyncio.Queue:
        """Call from the event loop. Returns a queue that receives this source's events."""
        queue: asyncio.Queue = asyncio.Queue()
        with self._lock:
            self._listeners[source_id].add((asyncio.get_running_loop(), queue))
        return queue

    def unsubscribe(self, source_id: uuid.UUID, queue: asyncio.Queue) -> None:
        with self._lock:
            listeners = self._listeners.get(source_id, set())
            listeners.difference_update({item for item in listeners if item[1] is queue})
            if not listeners:
                self._listeners.pop(source_id, None)

    def publish(self, source_id: uuid.UUID, event: dict) -> None:
        """Safe to call from any thread."""
        with self._lock:
            listeners = list(self._listeners.get(source_id, ()))
        for loop, queue in listeners:
            try:
                loop.call_soon_threadsafe(queue.put_nowait, event)
            except RuntimeError:
                pass  # that stream's loop has closed


broker = ProgressBroker()
