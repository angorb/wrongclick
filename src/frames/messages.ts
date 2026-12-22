import type { Point } from "./geometry";

/**
 * Messages between init() and connectFrame():
 *
 *   frame  -> parent  hello   the frame is ready
 *   parent -> frame   ready   the parent will handle right-clicks from now on
 *   frame  -> parent  open    the user right-clicked at `point`
 *   parent -> frame   opened  the menu is open
 *   parent -> frame   bye     the parent stopped handling right-clicks
 */
export type FrameMessage =
  | { type: "hello" }
  | { type: "ready" }
  | { type: "open"; point: Point }
  | { type: "opened" }
  | { type: "bye" };

const CHANNEL = "wrongclick";

export function post(target: Window, origin: string, message: FrameMessage): void {
  target.postMessage({ channel: CHANNEL, message }, origin);
}

/** Returns the message, or null when the data isn't exactly what we expect (F4). */
export function parseMessage(data: unknown): FrameMessage | null {
  if (!isObject(data) || data.channel !== CHANNEL || !isObject(data.message)) return null;
  const { type, point } = data.message;

  switch (type) {
    case "hello":
    case "ready":
    case "opened":
    case "bye":
      return { type };
    case "open":
      if (!isObject(point) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
      return { type, point: { x: Number(point.x), y: Number(point.y) } };
    default:
      return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
