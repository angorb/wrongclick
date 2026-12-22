import type { TriggerOptions } from "../config";
import type { ElementDetails, FormValue, FrameDetails } from "../payload-types";
import type { Point, Rect } from "./geometry";

/**
 * Messages between init() and connectFrame().
 *
 * From the frame to the parent:
 *   hello   the frame is ready
 *   open    the user right-clicked or picked an element
 *   hover   picker mode: what is under the pointer
 *   cancel  picker mode: the user pressed Esc
 *
 * From the parent to the frame:
 *   ready   the parent will handle this kind of right-click from now on
 *   opened  the menu is open
 *   closed  the menu or form is gone, so the focus can go back
 *   pick    picker mode starts
 *   unpick  picker mode ends
 *   bye     the parent stopped handling right-clicks
 *
 * The endpoint, headers and context are never part of a message (F5).
 */
export type FrameMessage =
  | OpenMessage
  | { type: "ready"; trigger: Required<TriggerOptions> }
  | { type: "hover"; rect: Rect | null }
  | { type: "hello" | "cancel" | "opened" | "closed" | "pick" | "unpick" | "bye" };

export interface OpenMessage {
  type: "open";
  /** Both in the coordinates of the connected frame. */
  point: Point;
  rect: Rect | null;
  target: FrameTarget;
}

/** What the frame captured, with its own capture settings applied (F6). */
export interface FrameTarget {
  element: ElementDetails;
  frame: {
    /** The page that called connectFrame(). */
    pageUrl: string;
    /** Same-origin frames between that page and the element. */
    path: FrameDetails["path"];
    /** The page that contains the element. */
    url: string;
    title: string | null;
  };
}

const CHANNEL = "wrongclick";

export function post(target: Window, origin: string, message: FrameMessage): void {
  target.postMessage({ channel: CHANNEL, message }, origin);
}

/**
 * Returns the message, or null when the data isn't exactly what we expect (F4). The result is
 * a new object with only the known fields, because it ends up in the report.
 */
export function parseMessage(data: unknown): FrameMessage | null {
  try {
    const envelope = object(data);
    return envelope.channel === CHANNEL ? readMessage(object(envelope.message)) : null;
  } catch {
    return null;
  }
}

function readMessage({ type, trigger, point, rect, target }: Fields): FrameMessage | null {
  switch (type) {
    case "hello":
    case "cancel":
    case "opened":
    case "closed":
    case "pick":
    case "unpick":
    case "bye":
      return { type };
    case "ready": {
      const { mode, modifier } = object(trigger);
      return {
        type,
        trigger: {
          mode: oneOf(mode, ["modifier", "always", "picker"]),
          modifier: oneOf(modifier, ["alt", "ctrl", "shift"]),
        },
      };
    }
    case "hover":
      return { type, rect: readRectOrNull(rect) };
    case "open": {
      const { x, y } = object(point);
      const { element, frame } = object(target);
      return {
        type,
        point: { x: number(x), y: number(y) },
        rect: readRectOrNull(rect),
        target: { element: readElement(object(element)), frame: readFrame(object(frame)) },
      };
    }
    default:
      return null;
  }
}

function readElement(fields: Fields): ElementDetails {
  const attributes: Record<string, string> = {};
  for (const [name, value] of Object.entries(object(fields.attributes))) {
    attributes[name] = string(value);
  }
  return {
    selector: string(fields.selector),
    shortSelector: string(fields.shortSelector),
    shadowPath: readShadowPath(fields.shadowPath),
    tag: string(fields.tag),
    text: stringOrNull(fields.text),
    attributes,
    rect: readRect(fields.rect),
    formValues:
      fields.formValues === null
        ? null
        : list(fields.formValues).map((value) => readFormValue(object(value))),
  };
}

function readFormValue(fields: Fields): FormValue {
  const { value, checked } = fields;
  return {
    selector: string(fields.selector),
    name: string(fields.name),
    label: stringOrNull(fields.label),
    type: string(fields.type),
    value: Array.isArray(value) ? value.map(string) : string(value),
    ...(checked === undefined ? {} : { checked: boolean(checked) }),
    truncated: boolean(fields.truncated),
  };
}

function readFrame(fields: Fields): FrameTarget["frame"] {
  return {
    pageUrl: string(fields.pageUrl),
    path: list(fields.path).map((item) => {
      const step = object(item);
      return {
        selector: string(step.selector),
        shadowPath: readShadowPath(step.shadowPath),
        url: string(step.url),
      };
    }),
    url: string(fields.url),
    title: stringOrNull(fields.title),
  };
}

function readRect(value: unknown): Rect {
  const { x, y, width, height } = object(value);
  return { x: number(x), y: number(y), width: number(width), height: number(height) };
}

function readRectOrNull(value: unknown): Rect | null {
  return value === null ? null : readRect(value);
}

function readShadowPath(value: unknown): string[] | null {
  return value === null ? null : list(value).map(string);
}

// Each of these returns the value when it has the right type and throws when it doesn't.

type Fields = Record<string, unknown>;

function object(value: unknown): Fields {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) return value as Fields;
  throw new TypeError("Expected an object");
}

function list(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  throw new TypeError("Expected a list");
}

function string(value: unknown): string {
  if (typeof value === "string") return value;
  throw new TypeError("Expected a string");
}

function stringOrNull(value: unknown): string | null {
  return value === null ? null : string(value);
}

function oneOf<T extends string>(value: unknown, allowed: T[]): T {
  if (allowed.includes(value as T)) return value as T;
  throw new TypeError("Expected a known word");
}

function number(value: unknown): number {
  if (Number.isFinite(value)) return value as number;
  throw new TypeError("Expected a number");
}

function boolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  throw new TypeError("Expected true or false");
}
