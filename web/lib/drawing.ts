/**
 * Whiteboard shapes, shared by VOD drawings and blank boards. Positions are fractions of
 * the frame (0 to 1), and a circle's radius is a fraction of its width, so a drawing fits
 * any screen size. Mirrors api/app/schemas.py. No imports, so node --test can load it.
 */

export type Point = [number, number];
export type QuickColor = "purple" | "blue" | "white" | "black";
/** Any other colour, from the picker: # and six lowercase hex digits. */
export type CustomColor = `#${string}`;
export type ShapeColor = QuickColor | CustomColor;
export type Surface = "vod" | "board";
export type Tool = "select" | "move" | "pen" | "arrow" | "circle" | "text" | "eraser";

type Geometry =
  | { type: "pen"; points: Point[] }
  | { type: "arrow"; from: Point; to: Point }
  | { type: "circle"; x: number; y: number; r: number }
  | { type: "text"; x: number; y: number; text: string }
  /** A pasted picture on a board: top left corner and size */
  | { type: "image"; x: number; y: number; w: number; h: number };

export type NewShape = { id: string; color: ShapeColor } & Geometry;
/** A saved shape. The API sets the author from the sign-in; the template's drawings have no id. */
export type Shape = NewShape & { author_id: string | null; author_name: string };

export interface CanvasPerson {
  user_id: string | null;
  name: string;
}

/** What a saved VOD drawing is about. Mirrors DRAWING_CATEGORIES in api/app/models.py. */
export const CATEGORY_LABELS = {
  macro: "Macro",
  jungle_pathing: "Jungle pathing",
  objective_setup: "Objective setup",
  teamfight: "Teamfight",
  vision: "Vision",
  positioning: "Positioning",
  draft_execution: "Draft execution",
  other: "Other",
} as const;
export type Category = keyof typeof CATEGORY_LABELS;

/** The details panel's fields. Always empty on boards. */
export interface DrawingDetails {
  category: Category | null;
  observation: string | null;
  takeaway: string | null;
}

/** What the details panel saves: the drawing's name, shown there as its title, and its details. */
export type DrawingChanges = Partial<DrawingDetails & { name: string | null }>;

/** The API's limit for a drawing's or board's name. */
export const MAX_NAME = 120;

/** The API's limit for the observation and the takeaway. */
export const MAX_DETAIL = 1000;

/** A VOD drawing or a blank board, without its shapes. */
export interface CanvasSummary extends DrawingDetails {
  id: string;
  /** A drawing's label (may be missing) or a board's title */
  name: string | null;
  version: number;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  /** Everyone who drew on it */
  people: CanvasPerson[];
  vod_id: string | null;
  seconds: number | null;
}

export interface Canvas extends CanvasSummary {
  shapes: Shape[];
}

export type LiveEvent =
  | { type: "snapshot"; version: number; canvas: Canvas }
  | { type: "added"; version: number; shape: Shape }
  | { type: "moved"; version: number; shape: Shape }
  | { type: "removed"; version: number; shape_id: string }
  | { type: "renamed"; version: number; name: string | null }
  | ({ type: "details"; version: number; name: string | null } & DrawingDetails)
  | { type: "deleted" };

/** The quick colours. Black would vanish on the dark VOD screen, and white on a white board. */
export const COLORS: Record<Surface, readonly QuickColor[]> = {
  vod: ["purple", "blue", "white"],
  board: ["purple", "blue", "black"],
};

export const COLOR_LABELS: Record<QuickColor, string> = { purple: "Purple", blue: "Blue", white: "White", black: "Black" };

export function isCustomColor(color: ShapeColor): color is CustomColor {
  return color.startsWith("#");
}

/** Black or white, whichever reads better on a note of this colour. */
export function textOn(color: CustomColor): "#000000" | "#ffffff" {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(color.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  // Where black and white have the same contrast
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000000" : "#ffffff";
}

/** What each colour is drawn with: a design token, or the custom colour itself. */
export function colorToken(color: ShapeColor, surface: Surface): string {
  if (isCustomColor(color)) return color;
  if (color === "purple") return surface === "vod" ? "var(--purple-soft)" : "var(--purple)";
  if (color === "blue") return "var(--blue)";
  return color === "white" ? "var(--white)" : "var(--text)";
}

const MAX_POINTS = 400;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const round = (value: number) => Math.round(value * 10_000) / 10_000;

export function toFraction(value: number, start: number, size: number): number {
  return size > 0 ? round(clamp((value - start) / size)) : 0;
}

/** A distance in fractions of the width. aspect is width divided by height. */
export function distance(a: Point, b: Point, aspect: number): number {
  return Math.hypot(a[0] - b[0], (a[1] - b[1]) / aspect);
}

function distanceToSegment(p: Point, a: Point, b: Point, aspect: number): number {
  const [px, py, ax, ay, bx, by] = [p[0], p[1] / aspect, a[0], a[1] / aspect, b[0], b[1] / aspect];
  const length = (bx - ax) ** 2 + (by - ay) ** 2;
  const t = length === 0 ? 0 : clamp(((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length);
  return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
}

/** Drops points that barely change the line, so a long stroke stays small to save and send. */
export function thinPoints(points: Point[], aspect: number, tolerance = 0.001): Point[] {
  const keep = new Set([0, points.length - 1]);
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let furthest = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(points[i], points[first], points[last], aspect);
      if (d > furthest) [furthest, index] = [d, i];
    }
    if (index !== -1 && furthest > tolerance) {
      keep.add(index);
      stack.push([first, index], [index, last]);
    }
  }
  const kept = points.filter((_, i) => keep.has(i));
  return kept.length > MAX_POINTS ? thinPoints(points, aspect, tolerance * 2) : kept;
}

/** The shape a drag makes, or null when it is too small to be meant. */
export function shapeFromDrag(
  tool: Tool,
  points: Point[],
  color: ShapeColor,
  id: string,
  aspect: number,
): NewShape | null {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || points.length < 2) return null;
  if (tool === "pen") return { id, color, type: "pen", points: thinPoints(points, aspect) };
  const size = distance(first, last, aspect);
  if (size < 0.008) return null;
  if (tool === "arrow") return { id, color, type: "arrow", from: first, to: last };
  if (tool === "circle") return { id, color, type: "circle", x: first[0], y: first[1], r: round(Math.min(1, size)) };
  return null;
}

/** The API's limit for a note. Typed notes are kept shorter. */
export const MAX_TEXT = 1000;

/** A pasted picture's place: at most 40% of the board, centred on a point, never over the edge. */
export function placeImage(width: number, height: number, at: Point, aspect: number): { x: number; y: number; w: number; h: number } {
  const shape = (width / height) / aspect; // the picture's width for each height, in fractions
  const w = Math.min(0.4, width / 1200, 0.6 * shape);
  const h = w / shape;
  return {
    x: round(Math.min(1 - w, Math.max(0, at[0] - w / 2))),
    y: round(Math.min(1 - h, Math.max(0, at[1] - h / 2))),
    w: round(w),
    h: round(h),
  };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Whether a point is within reach of a pen line, arrow or circle's edge. */
function nearLine(shape: NewShape, point: Point, aspect: number, reach: number): boolean {
  if (shape.type === "circle") return Math.abs(distance(point, [shape.x, shape.y], aspect) - shape.r) <= reach;
  if (shape.type === "arrow") return distanceToSegment(point, shape.from, shape.to, aspect) <= reach;
  if (shape.type !== "pen") return false;
  return shape.points.some((p, n) => n > 0 && distanceToSegment(point, shape.points[n - 1], p, aspect) <= reach);
}

function nearBox(box: Box, [x, y]: Point, aspect: number, reach: number): boolean {
  const nearest: Point = [Math.min(box.x + box.w, Math.max(box.x, x)), Math.min(box.y + box.h, Math.max(box.y, y))];
  return distance([x, y], nearest, aspect) <= reach;
}

/** The topmost shape under a point. Pictures are under the lines. Text notes are separate elements, so they are left out. */
export function hitTest<S extends NewShape>(shapes: S[], point: Point, aspect: number, reach = 0.014): S | null {
  const line = shapes.findLast((shape) => nearLine(shape, point, aspect, reach));
  return line ?? shapes.findLast((shape) => shape.type === "image" && nearBox(shape, point, aspect, 0)) ?? null;
}

/**
 * What a round eraser touches as it glides from one point to another, however fast it moves.
 * radius is a fraction of the width. Notes are sized by their text, so their boxes are passed in.
 */
export function touchedBy(
  shapes: NewShape[],
  from: Point,
  to: Point,
  radius: number,
  aspect: number,
  noteBoxes: ReadonlyMap<string, Box>,
): { marks: string[]; pictures: string[] } {
  const steps = Math.max(1, Math.ceil(distance(from, to, aspect) / radius));
  const path = Array.from({ length: steps + 1 }, (_, n): Point => [
    from[0] + ((to[0] - from[0]) * n) / steps,
    from[1] + ((to[1] - from[1]) * n) / steps,
  ]);
  const touches = (shape: NewShape) => {
    const box = shape.type === "image" ? shape : noteBoxes.get(shape.id);
    return path.some((p) => (box ? nearBox(box, p, aspect, radius) : nearLine(shape, p, aspect, radius)));
  };
  const touched = shapes.filter(touches);
  return {
    marks: touched.filter((s) => s.type !== "image").map((s) => s.id),
    pictures: touched.filter((s) => s.type === "image").map((s) => s.id),
  };
}

const outline = (shape: NewShape): Point[] =>
  shape.type === "pen" ? shape.points : shape.type === "arrow" ? [shape.from, shape.to] : [[shape.x, shape.y]];

/** The point a shape is moved by: a line's first point, a circle's centre, or a note's or picture's x and y. */
export const anchorOf = (shape: NewShape): Point => outline(shape)[0];

/** The shape with its anchor somewhere else, kept inside the frame. Mirrors moved() in the API. */
export function moveShape<S extends NewShape>(shape: S, to: Point): S {
  const points = outline(shape);
  const size = shape.type === "image" ? [shape.w, shape.h] : [0, 0];
  const [dx, dy] = [0, 1].map((axis) => {
    const values = points.map((p) => p[axis]);
    return round(Math.max(-Math.min(...values), Math.min(1 - Math.max(...values) - size[axis], to[axis] - values[0])));
  });
  const shift = ([x, y]: Point): Point => [round(clamp(x + dx)), round(clamp(y + dy))];
  if (shape.type === "pen") return { ...shape, points: shape.points.map(shift) };
  if (shape.type === "arrow") return { ...shape, from: shift(shape.from), to: shift(shape.to) };
  const [x, y] = shift(points[0]);
  return { ...shape, x, y };
}

/** Pasted paragraphs are laid out wider than short notes, and always kept whole inside the frame. */
export const isLongNote = (text: string) => text.length > 200 || text.includes("\n");

// Short notes past these points open towards the middle instead of leaving the frame.
const FLIP: Point = [0.6, 0.85];

/** How far a note is pulled back over its anchor, as a share of its own size. */
export function noteShift([x, y]: Point, long: boolean): Point {
  return long ? [x, y] : [x > FLIP[0] ? 1 : 0, y > FLIP[1] ? 1 : 0];
}

/** The anchor that puts a note's top left corner at a place, given its size on this screen. */
export function noteAnchor(box: Box, long: boolean): Point {
  const along = (start: number, size: number, flip: number) => {
    const room = Math.max(0, 1 - size);
    const at = Math.min(room, Math.max(0, start));
    if (long) return room > 0 ? at / room : 0;
    return at > flip ? at + size : at;
  };
  return [round(clamp(along(box.x, box.w, FLIP[0]))), round(clamp(along(box.y, box.h, FLIP[1])))];
}

/** Where a shape's name tag points: near its edge, not over its middle. */
export function tagAnchor(shape: NewShape, aspect: number): Point {
  if (shape.type === "circle") return [clamp(shape.x), clamp(shape.y - shape.r * aspect)];
  if (shape.type === "arrow") return shape.from;
  if (shape.type === "pen") return shape.points[0];
  if (shape.type === "image") return [shape.x + shape.w / 2, shape.y];
  return [shape.x, shape.y];
}

export interface NameTagSpot {
  shapeId: string;
  authorId: string | null;
  authorName: string;
  at: Point;
}

const sameAuthor = (a: NameTagSpot, b: NameTagSpot) =>
  a.authorId === b.authorId && (a.authorId !== null || a.authorName === b.authorName);

/**
 * The name tags to show: every active shape's (hovered, focused or just arrived), and with
 * showAll everyone's. One person's nearby shapes share a tag, so the frame stays readable.
 */
export function nameTags(shapes: Shape[], active: ReadonlySet<string>, showAll: boolean, aspect: number): NameTagSpot[] {
  const tags: NameTagSpot[] = [];
  const ordered = [...shapes.filter((s) => active.has(s.id)), ...(showAll ? shapes.filter((s) => !active.has(s.id)) : [])];
  for (const shape of ordered) {
    const tag = { shapeId: shape.id, authorId: shape.author_id, authorName: shape.author_name, at: tagAnchor(shape, aspect) };
    if (!tags.some((other) => sameAuthor(other, tag) && distance(other.at, tag.at, aspect) < 0.15)) tags.push(tag);
  }
  return tags;
}

/** Applies a live change. Changes may repeat (your own arrives twice), so each is applied once. */
export function applyLive(canvas: Canvas | null, event: LiveEvent): Canvas | null {
  if (event.type === "snapshot") return event.canvas;
  if (event.type === "deleted" || !canvas) return null;
  const version = Math.max(canvas.version, event.version);
  if (event.type === "renamed") return { ...canvas, version, name: event.name };
  if (event.type === "details") {
    const { name, category, observation, takeaway } = event;
    return { ...canvas, version, name, category, observation, takeaway };
  }
  if (event.type === "removed") return { ...canvas, version, shapes: canvas.shapes.filter((s) => s.id !== event.shape_id) };
  if (event.type === "moved") {
    return { ...canvas, version, shapes: canvas.shapes.map((s) => (s.id === event.shape.id ? event.shape : s)) };
  }
  if (canvas.shapes.some((s) => s.id === event.shape.id)) return { ...canvas, version };
  return { ...canvas, version, shapes: [...canvas.shapes, event.shape] };
}

/** The drawing's moment in the video, such as 1:48 or 1:02:05. */
export function videoTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}
