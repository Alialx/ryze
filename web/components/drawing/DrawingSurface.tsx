"use client";

import { memo, useRef, useState } from "react";

import { NameTag, usePeople } from "@/components/drawing/people";
import { Avatar } from "@/components/ui/avatar";
import type { DrawingTools } from "@/components/drawing/DrawingToolbar";
import {
  anchorOf,
  colorToken,
  isCustomColor,
  textOn,
  hitTest,
  isLongNote,
  moveShape,
  nameTags,
  noteAnchor,
  noteShift,
  shapeFromDrag,
  toFraction,
  touchedBy,
  type Box,
  type NewShape,
  type Point,
  type Shape,
  type QuickColor,
  type Surface,
} from "@/lib/drawing";
import { FIELD_CLASS } from "@/lib/fields";
import { cn } from "@/lib/utils";

const WIDTH = 1000;
const ERASER_RADIUS = 14; // pixels
const SHAPE_NAMES = { pen: "Pen line", arrow: "Arrow", circle: "Circle", text: "Note", image: "Picture" };

// Text needs a solid background to stay readable over a video, so notes are small chips.
const NOTE_COLORS: Record<QuickColor, string> = {
  purple: "bg-purple-tint text-purple-strong",
  blue: "bg-blue-tint text-purple-strong",
  white: "bg-white text-black",
  black: "bg-black text-white",
};

/** A shape being dragged. to is null until it has really moved. */
interface Move {
  id: string;
  grabbed: Point;
  anchor: Point;
  /** Notes are sized by their text, so they are moved by their corner on this screen */
  note: { box: Box; long: boolean } | null;
  to: Point | null;
}

/** One stroke of the eraser. */
interface Rub {
  id: string;
  at: Point;
  erased: string[];
  pictures: string[];
}

/** Remembered, so drawing one line doesn't work out every other line again on each pointer move. */
const Outline = memo(function Outline({ shape, height, surface }: { shape: NewShape; height: number; surface: Surface }) {
  const at = ([x, y]: Point) => [x * WIDTH, y * height] as const;
  let path = "";
  if (shape.type === "pen") {
    path = shape.points.map((p, n) => `${n ? "L" : "M"}${at(p).join(" ")}`).join("");
  } else if (shape.type === "arrow") {
    const [x1, y1] = at(shape.from);
    const [x2, y2] = at(shape.to);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const head = Math.min(24, Math.hypot(x2 - x1, y2 - y1) / 2);
    const barb = (turn: number) => `${x2 - head * Math.cos(angle + turn)} ${y2 - head * Math.sin(angle + turn)}`;
    path = `M${x1} ${y1}L${x2} ${y2}M${barb(0.5)}L${x2} ${y2}L${barb(-0.5)}`;
  } else if (shape.type === "circle") {
    const [x, y] = at([shape.x, shape.y]);
    const r = shape.r * WIDTH;
    path = `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  }
  const line = { d: path, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <>
      {/* A dark edge keeps the line visible on bright parts of the video */}
      {surface === "vod" && <path {...line} stroke="var(--text)" strokeWidth={8} />}
      <path {...line} stroke={colorToken(shape.color, surface)} strokeWidth={4.5} />
    </>
  );
});

/**
 * The drawing itself, laid over a frame of the same shape. Lines are SVG; notes and name
 * tags are elements on top, so they keep a readable size on any screen.
 */
export function DrawingSurface({
  surface,
  aspect,
  shapes: savedShapes,
  tools,
  enabled,
  arrived,
  canErase,
  onAdd,
  onMove,
  onErase,
  renderImage,
}: {
  surface: Surface;
  /** Width divided by height */
  aspect: number;
  shapes: Shape[];
  tools: DrawingTools;
  /** False to only look: shapes still show who drew them */
  enabled: boolean;
  /** Teammates' shapes that just came in, which show their name tag for a moment */
  arrived: ReadonlySet<string>;
  canErase: (shape: Shape) => boolean;
  onAdd: (shape: NewShape) => void;
  onMove: (shapeId: string, to: Point) => void;
  /** stroke is the same for everything one glide of the eraser takes */
  onErase: (shapeIds: string[], stroke: string) => void;
  /** Boards show pasted pictures; VODs have none */
  renderImage?: (shapeId: string) => React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Point[] | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const [note, setNote] = useState<Point | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [eraser, setEraser] = useState<Point | null>(null);
  const [rub, setRub] = useState<Rub | null>(null);
  const find = usePeople();

  const shapes = move?.to ? savedShapes.map((s) => (s.id === move.id ? moveShape(s, move.to!) : s)) : savedShapes;
  const tool = enabled ? tools.tool : "select";
  const height = WIDTH / aspect;
  const dragging = tool === "pen" || tool === "arrow" || tool === "circle";
  const draft = drag && shapeFromDrag(tool, drag, tools.color, "draft", aspect);
  const notes = shapes.filter((s) => s.type === "text");
  const images = shapes.filter((s) => s.type === "image");
  const lines = shapes.filter((s) => s.type !== "text" && s.type !== "image");
  const tags = nameTags(shapes, new Set([...arrived, ...(pointed ? [pointed] : [])]), tools.showNames, aspect);

  function pointAt(event: React.PointerEvent): Point {
    const rect = box.current!.getBoundingClientRect();
    return [toFraction(event.clientX, rect.left, rect.width), toFraction(event.clientY, rect.top, rect.height)];
  }

  const reachFor = (event: React.PointerEvent) => (event.pointerType === "touch" ? 0.035 : 0.014);

  function hit(event: React.PointerEvent): Shape | null {
    const noteId = (event.target as Element).closest<HTMLElement>("[data-note]")?.dataset.note;
    return shapes.find((s) => s.id === noteId) ?? hitTest(shapes, pointAt(event), aspect, reachFor(event));
  }

  /** Where the notes are on this screen, as fractions of the frame. */
  function noteBoxes(): Map<string, Box> {
    const frame = box.current!.getBoundingClientRect();
    return new Map(
      [...box.current!.querySelectorAll<HTMLElement>("[data-note]")].map((note) => {
        const rect = note.getBoundingClientRect();
        const place = {
          x: (rect.left - frame.left) / frame.width,
          y: (rect.top - frame.top) / frame.height,
          w: rect.width / frame.width,
          h: rect.height / frame.height,
        };
        return [note.dataset.note!, place];
      }),
    );
  }

  /** Erases the lines and notes the eraser passes over. Pictures wait for the end of the stroke. */
  function glide(stroke: Rub, to: Point): Rub {
    const mine = shapes.filter((s) => canErase(s) && !stroke.erased.includes(s.id));
    const radius = ERASER_RADIUS / box.current!.clientWidth;
    const { marks, pictures } = touchedBy(mine, stroke.at, to, radius, aspect, noteBoxes());
    if (marks.length > 0) onErase(marks, stroke.id);
    return {
      ...stroke,
      at: to,
      erased: [...stroke.erased, ...marks],
      pictures: [...new Set([...stroke.pictures, ...pictures])],
    };
  }

  function onPointerDown(event: React.PointerEvent) {
    if (event.button !== 0 || (event.target as Element).closest("input")) return;
    const point = pointAt(event);
    if (dragging) {
      event.currentTarget.setPointerCapture(event.pointerId);
      setPointed(null);
      setDrag([point]);
    } else if (tool === "text") {
      if ((event.target as Element).closest("[data-note]")) return;
      event.preventDefault(); // keep focus for the new note's field
      setNote(point);
    } else if (tool === "eraser") {
      event.currentTarget.setPointerCapture(event.pointerId);
      setPointed(null);
      setEraser(point);
      setRub(glide({ id: crypto.randomUUID(), at: point, erased: [], pictures: [] }, point));
    } else {
      const shape = hit(event);
      setPointed(shape?.id ?? null);
      if (!shape || tool !== "move") return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const note = shape.type === "text" ? { box: noteBoxes().get(shape.id)!, long: isLongNote(shape.text) } : null;
      setMove({ id: shape.id, grabbed: point, anchor: anchorOf(shape), note, to: null });
    }
  }

  function onPointerMove(event: React.PointerEvent) {
    const point = pointAt(event);
    if (drag) setDrag((points) => points && [...points, point]);
    else if (move) {
      const [dx, dy] = [point[0] - move.grabbed[0], point[1] - move.grabbed[1]];
      // A click that shakes a little isn't a move
      if (!move.to && Math.hypot(dx, dy / aspect) < 0.004) return;
      const to: Point = move.note
        ? noteAnchor({ ...move.note.box, x: move.note.box.x + dx, y: move.note.box.y + dy }, move.note.long)
        : [move.anchor[0] + dx, move.anchor[1] + dy];
      setMove({ ...move, to });
    } else if (tool === "eraser") {
      if (event.pointerType !== "touch" || rub) setEraser(point);
      if (rub) setRub(glide(rub, point));
      else setPointed(null);
    } else if (event.pointerType !== "touch") {
      setPointed(hit(event)?.id ?? null);
    }
  }

  function onPointerUp(event: React.PointerEvent) {
    if (move) {
      const shape = shapes.find((s) => s.id === move.id);
      if (move.to && shape) onMove(move.id, anchorOf(shape)); // the place it shows, inside the frame
      setMove(null);
    } else if (rub) {
      const stroke = glide(rub, pointAt(event));
      // Rubbing out a line on a picture keeps the picture.
      if (stroke.erased.length === 0 && stroke.pictures.length > 0) onErase(stroke.pictures, stroke.id);
      setRub(null);
      if (event.pointerType === "touch") setEraser(null);
    } else if (drag) {
      const shape = shapeFromDrag(tool, [...drag, pointAt(event)], tools.color, crypto.randomUUID(), aspect);
      setDrag(null);
      if (shape) onAdd(shape);
    }
  }

  function cancel() {
    setDrag(null);
    setMove(null);
    setRub(null);
    setEraser(null);
  }

  function saveNote(text: string) {
    if (note && text.trim()) {
      onAdd({ id: crypto.randomUUID(), type: "text", color: tools.color, x: note[0], y: note[1], text: text.trim() });
    }
    setNote(null);
  }

  /** Keyboard users reach each shape with Tab, and erase with Delete. */
  function reachable(shape: Shape) {
    const author = find(shape.author_id, shape.author_name).name;
    return {
      tabIndex: dragging || tool === "text" ? -1 : 0,
      "aria-label": `${shape.type === "text" ? `${shape.text}, note` : SHAPE_NAMES[shape.type]} by ${author}`,
      onFocus: () => setPointed(shape.id),
      onBlur: () => setPointed((current) => (current === shape.id ? null : current)),
      onKeyDown: (event: React.KeyboardEvent) => {
        if (!enabled || (event.key !== "Delete" && event.key !== "Backspace")) return;
        event.preventDefault();
        if (!canErase(shape)) return;
        setPointed(null);
        onErase([shape.id], crypto.randomUUID());
      },
    };
  }

  const placeNote = (at: Point, long = false): React.CSSProperties => {
    const [x, y] = noteShift(at, long);
    return { left: `${at[0] * 100}%`, top: `${at[1] * 100}%`, transform: `translate(${-x * 100}%, ${-y * 100}%)` };
  };
  // Only an untouched stroke takes pictures; until it ends they look half erased.
  const fading = (shape: Shape) => !!rub && rub.erased.length === 0 && rub.pictures.includes(shape.id);

  return (
    <div
      ref={box}
      className={cn(
        "absolute inset-0 overflow-hidden rounded-inner select-none",
        (dragging || tool === "move" || tool === "eraser") && "touch-none",
        dragging && "cursor-crosshair",
        tool === "text" && "cursor-text",
        tool === "eraser" && "cursor-none",
        tool === "move" && (move ? "cursor-grabbing" : "cursor-grab"),
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={cancel}
      onPointerLeave={() => {
        if (drag || move || rub) return;
        setPointed(null);
        setEraser(null);
      }}
    >
      {/* Pictures sit under the lines, so they can be drawn on */}
      {images.map((shape) => (
        <div
          key={shape.id}
          role="img"
          {...reachable(shape)}
          className={cn(
            "absolute focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            fading(shape) && "opacity-50",
          )}
          style={{ left: `${shape.x * 100}%`, top: `${shape.y * 100}%`, width: `${shape.w * 100}%`, height: `${shape.h * 100}%` }}
        >
          {renderImage?.(shape.id)}
        </div>
      ))}
      <svg viewBox={`0 0 ${WIDTH} ${height}`} className="absolute inset-0 size-full" role="group" aria-label="Drawing">
        {lines.map((shape) => (
          <g
            key={shape.id}
            role="img"
            {...reachable(shape)}
            className="outline-none"
          >
            <Outline shape={shape} height={height} surface={surface} />
          </g>
        ))}
        {draft && <Outline shape={draft} height={height} surface={surface} />}
      </svg>

      {notes.map((shape) => {
        const person = find(shape.author_id, shape.author_name);
        const long = isLongNote(shape.text);
        return (
          <div
            key={shape.id}
            data-note={shape.id}
            role="note"
            {...reachable(shape)}
            className={cn(
              long ? "max-h-full max-w-[min(50%,32rem)] overflow-y-auto" : "max-w-[min(40%,16rem)]",
              "absolute flex w-max items-start gap-1.5 rounded-[14px] p-1 pr-2.5 text-xs leading-5 font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:text-sm",
              !isCustomColor(shape.color) && NOTE_COLORS[shape.color],
              dragging && "pointer-events-none",
            )}
            style={{
              ...placeNote([shape.x, shape.y], long),
              ...(isCustomColor(shape.color) && { backgroundColor: shape.color, color: textOn(shape.color) }),
            }}
          >
            <Avatar src={person.avatar} name={person.name} className="size-5 text-[9px]" />
            <span className="min-w-0 break-words whitespace-pre-wrap">{shape.text}</span>
          </div>
        );
      })}

      {note && (
        <input
          autoFocus
          aria-label="Note text"
          placeholder="Type a note, then press Enter"
          maxLength={200}
          className={cn(FIELD_CLASS, "absolute h-9 w-60 max-w-[60%]")}
          style={placeNote(note)}
          onBlur={(event) => saveNote(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) saveNote(event.currentTarget.value);
            if (event.key === "Escape") setNote(null);
          }}
        />
      )}

      {tool === "eraser" && eraser && (
        <span
          aria-hidden
          data-eraser
          className="pointer-events-none absolute -translate-1/2 rounded-full border-2 border-white outline-2 outline-purple-strong"
          style={{ left: `${eraser[0] * 100}%`, top: `${eraser[1] * 100}%`, width: ERASER_RADIUS * 2, height: ERASER_RADIUS * 2 }}
        />
      )}

      {tags.map((tag) => (
        <span
          key={tag.shapeId}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-full pb-1"
          // Kept inside the frame, so tags at an edge aren't cut off
          style={{
            left: `clamp(5.5rem, ${tag.at[0] * 100}%, calc(100% - 5.5rem))`,
            top: `max(1.75rem, ${tag.at[1] * 100}%)`,
          }}
        >
          <NameTag person={find(tag.authorId, tag.authorName)} />
        </span>
      ))}
    </div>
  );
}
