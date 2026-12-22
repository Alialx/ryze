/** How far the eyes may move, in screen pixels */
export const EYE_MAX_OFFSET = 6;
/** Pointer distance, in pixels, at which the eyes reach their full offset */
export const EYE_REACH = 320;

export type Point = { x: number; y: number };

/**
 * Where the eyes look: toward the pointer, further the further away it is,
 * clamped to EYE_MAX_OFFSET.
 */
export function eyeOffset(center: Point, pointer: Point, max = EYE_MAX_OFFSET, reach = EYE_REACH): Point {
  const dx = pointer.x - center.x;
  const dy = pointer.y - center.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { x: 0, y: 0 };
  const length = Math.min(distance / reach, 1) * max;
  return { x: (dx / distance) * length, y: (dy / distance) * length };
}

/** One smoothing step from current toward target. */
export function lerpPoint(current: Point, target: Point, amount: number): Point {
  return {
    x: current.x + (target.x - current.x) * amount,
    y: current.y + (target.y - current.y) * amount,
  };
}

/** Whether two points are close enough to stop animating. */
export function settled(a: Point, b: Point, epsilon = 0.01): boolean {
  return Math.abs(a.x - b.x) < epsilon && Math.abs(a.y - b.y) < epsilon;
}
