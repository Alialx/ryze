"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { useNoticeNewcomer } from "@/components/drawing/people";
import { ApiError, api, apiRequest, useMe, type CanvasKind } from "@/lib/api";
import { anchorOf, applyLive, moveShape, type Canvas, type DrawingChanges, type LiveEvent, type NewShape, type Point, type Shape } from "@/lib/drawing";
import { followEvents } from "@/lib/uploads";

const ARRIVAL_TAG_MS = 3000;

function explain(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.detail ? error.detail : fallback;
}

/** Something you did, for Undo. */
type Step =
  | { type: "add"; shapeId: string }
  | { type: "move"; shapeId: string; from: Point }
  | { type: "erase"; stroke: string; canvasId: string | null; shapes: Shape[] };

type Send = (canvasId: string) => Promise<{ version: number; shape: Shape }>;

/**
 * One drawing or board, kept live. Finished shapes save themselves and show straight away;
 * teammates' shapes arrive through the stream.
 *
 * A VOD moment with no drawing yet has id null: the first shape creates it. newKey names that
 * moment, so shapes drawn while it is being created go to the right place.
 */
export function useCanvas({
  kind,
  id,
  newKey = "",
  create,
  onCreated,
  onDeleted,
}: {
  kind: CanvasKind;
  id: string | null;
  newKey?: string;
  create?: (shape: NewShape) => Promise<Canvas>;
  onCreated?: (canvas: Canvas, newKey: string) => void;
  onDeleted?: (id: string) => void;
}) {
  const me = useMe().data;
  const [canvas, setCanvas] = useState<Canvas | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [saving, setSaving] = useState<{ target: string; shape: Shape }[]>([]);
  const [erasing, setErasing] = useState<ReadonlySet<string>>(new Set());
  const [arrived, setArrived] = useState<ReadonlySet<string>>(new Set());
  const [moving, setMoving] = useState<{ key: string; shapeId: string; to: Point }[]>([]);
  const [history, setHistory] = useState<Step[]>([]);
  const turns = useRef(new Map<string, Promise<void>>());
  // The drawing each new shape was saved in: a first shape makes its drawing
  const homes = useRef(new Map<string, string>());
  const creating = useRef(new Map<string, Promise<Canvas>>());

  const noticeNewcomer = useNoticeNewcomer();
  const onLive = useEffectEvent((streamId: string, event: LiveEvent) => {
    if (event.type === "deleted") {
      onDeleted?.(streamId);
      return;
    }
    setCanvas((current) => applyLive(current?.id === streamId ? current : null, event));
    if (event.type === "added" && event.shape.author_id !== me?.user_id) {
      if (event.shape.author_id) noticeNewcomer(event.shape.author_id);
      const shapeId = event.shape.id;
      setArrived((current) => new Set(current).add(shapeId));
      setTimeout(() => setArrived((current) => new Set([...current].filter((s) => s !== shapeId))), ARRIVAL_TAG_MS);
    }
  });
  const onStreamError = useEffectEvent((streamId: string, error: unknown) => {
    if (error instanceof ApiError && error.status === 404) onDeleted?.(streamId);
    else setFailedId(streamId);
  });

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    followEvents({
      signal: controller.signal,
      open: (signal) => apiRequest(`/${kind}/${id}/live`, { signal, headers: { Accept: "text/event-stream" } }),
      onEvent: (event) => {
        if (controller.signal.aborted) return true;
        onLive(id, event as LiveEvent);
        return (event as LiveEvent).type === "deleted";
      },
      // Keep trying through lost connections and server errors, but not refusals.
      shouldRetry: (error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    }).catch((error) => onStreamError(id, error));
    return () => controller.abort();
  }, [kind, id]);

  // Leaving while a change is still being saved would lose it.
  const isSaving = saving.length + moving.length + erasing.size > 0;
  useEffect(() => {
    if (!isSaving) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isSaving]);

  async function save(canvasId: string, shape: NewShape, send: Send = (to) => api.addShape(kind, to, shape)) {
    const saved = await send(canvasId);
    // Skip it when the stream is already ahead: the shape may have been erased since.
    setCanvas((current) =>
      current?.id === canvasId && saved.version > current.version ? applyLive(current, { type: "added", ...saved }) : current,
    );
  }

  /** Changes to one shape happen in order: a shape can be moved or erased while it is still being saved. */
  function inTurn(shapeId: string, work: () => Promise<void>): Promise<void> {
    const next = (turns.current.get(shapeId) ?? Promise.resolve()).then(work);
    turns.current.set(shapeId, next);
    return next.finally(() => {
      if (turns.current.get(shapeId) === next) turns.current.delete(shapeId);
    });
  }

  const remember = (step: Step) => setHistory((current) => [...current.slice(-99), step]);

  /** send saves a shape its own way: a pasted picture goes with its file. */
  function add(shape: NewShape, send?: Send, { undoing = false } = {}) {
    if (!me) return;
    const target = id ?? newKey;
    setSaving((current) => [...current, { target, shape: { ...shape, author_id: me.user_id, author_name: me.display_name } }]);
    if (!undoing) remember({ type: "add", shapeId: shape.id });
    void inTurn(shape.id, async () => {
      try {
        const started = creating.current.get(target);
        if (id) {
          await save(id, shape, send);
          homes.current.set(shape.id, id);
        } else if (started) {
          const home = (await started).id;
          await save(home, shape);
          homes.current.set(shape.id, home);
        } else if (create) {
          const request = create(shape);
          creating.current.set(target, request);
          try {
            const made = await request;
            homes.current.set(shape.id, made.id);
            setCanvas(made);
            setSaving((current) => current.map((s) => (s.target === target ? { ...s, target: made.id } : s)));
            onCreated?.(made, target);
          } finally {
            creating.current.delete(target);
          }
        }
      } catch (error) {
        toast(explain(error, "Ryze couldn't save that. Check your connection and try again."));
      } finally {
        setSaving((current) => current.filter((s) => s.shape.id !== shape.id));
      }
    });
  }

  /** Moves a shape's anchor. It shows there straight away. */
  function move(shapeId: string, to: Point, { undoing = false } = {}) {
    const shape = shapes.find((s) => s.id === shapeId);
    if (!shape) return;
    const from = anchorOf(shape);
    const key = crypto.randomUUID();
    if (!undoing) remember({ type: "move", shapeId, from });
    setMoving((current) => [...current, { key, shapeId, to }]);
    void inTurn(shapeId, async () => {
      const home = homes.current.get(shapeId) ?? id;
      try {
        if (!home) return; // it was never saved
        const saved = await api.moveShape(kind, home, shapeId, to);
        setCanvas((current) =>
          current?.id === home && saved.version > current.version ? applyLive(current, { type: "moved", ...saved }) : current,
        );
      } catch (error) {
        toast(explain(error, "Ryze couldn't move that. Try again."));
      } finally {
        setMoving((current) => current.filter((m) => m.key !== key));
      }
    });
  }

  /** Erases shapes. Those from one stroke of the eraser come back together with Undo. */
  function erase(shapeIds: string[], stroke: string, { undoing = false } = {}) {
    const erased = shapes.filter((s) => shapeIds.includes(s.id));
    if (erased.length === 0) return;
    if (!undoing) {
      setHistory((current) => {
        const last = current.at(-1);
        if (last?.type === "erase" && last.stroke === stroke) {
          return [...current.slice(0, -1), { ...last, shapes: [...last.shapes, ...erased.filter((s) => !last.shapes.some((l) => l.id === s.id))] }];
        }
        return [...current.slice(-99), { type: "erase", stroke, canvasId: id, shapes: erased }];
      });
    }
    setErasing((current) => new Set([...current, ...erased.map((s) => s.id)]));
    for (const { id: shapeId } of erased) {
      void inTurn(shapeId, async () => {
        const home = homes.current.get(shapeId) ?? id;
        try {
          if (!home) return;
          await api.removeShape(kind, home, shapeId);
          setCanvas((current) =>
            current?.id === home ? applyLive(current, { type: "removed", version: current.version, shape_id: shapeId }) : current,
          );
        } catch (error) {
          toast(explain(error, "Ryze couldn't erase that. Try again."));
        } finally {
          setErasing((current) => new Set([...current].filter((s) => s !== shapeId)));
        }
      });
    }
  }

  /** Saves a drawing's title and details and shows them straight away. Throws when it can't. */
  async function saveDetails(changes: DrawingChanges) {
    if (!id) return;
    const { version, name, category, observation, takeaway } = await api.updateDetails(id, changes);
    setCanvas((current) =>
      current?.id === id && version > current.version
        ? applyLive(current, { type: "details", version, name, category, observation, takeaway })
        : current,
    );
  }

  /** Brings back your own lines and notes. Pictures' files are gone, and others' shapes would become yours. */
  function restore(erased: Shape[]) {
    const mine = erased.filter((s) => s.type !== "image" && s.author_id === me?.user_id);
    for (const shape of mine) add(shape, undefined, { undoing: true });
    if (mine.length < erased.length) toast("Pictures and teammates' shapes can't be brought back");
  }

  const current = canvas && canvas.id === id ? canvas : null;
  const saved = current?.shapes ?? [];
  const savedIds = new Set(saved.map((s) => s.id));
  const waiting = saving.filter((s) => s.target === (id ?? newKey) && !savedIds.has(s.shape.id)).map((s) => s.shape);
  const shapes = [...saved, ...waiting]
    .filter((s) => !erasing.has(s.id))
    .map((s) => {
      const to = moving.findLast((m) => m.shapeId === s.id)?.to;
      return to ? moveShape(s, to) : s;
    });

  // The last thing you did that is still there to undo; steps from another drawing are skipped.
  const lastStep = history.findLastIndex((step) =>
    step.type === "erase" ? step.canvasId === id : shapes.some((s) => s.id === step.shapeId),
  );
  function undo() {
    const step = history[lastStep];
    setHistory(history.slice(0, lastStep));
    if (step.type === "add") erase([step.shapeId], step.shapeId, { undoing: true });
    else if (step.type === "move") move(step.shapeId, step.from, { undoing: true });
    else restore(step.shapes);
  }

  return {
    canvas: current,
    shapes,
    arrived,
    loading: id !== null && !current && failedId !== id,
    failed: id !== null && failedId === id,
    add,
    move,
    erase,
    saveDetails,
    undo: lastStep >= 0 ? undo : null,
  };
}
