import type { Point } from "./frames/geometry";
import { guarded } from "./log";
import { documentOf, read, rectOf, windowOf } from "./safe-dom";
import { openShield, type Shield } from "./ui/shield";

/** How long to wait for the click after the pointer is released. */
const CLICK_WAIT_MS = 50;

const POINTER_EVENTS = [
  "pointerover",
  "pointermove",
  "pointerdown",
  "mousedown",
  "pointerup",
  "mouseup",
  "click",
] as const;

export interface PickerInput {
  /** Whether elements in this window are for us at all. */
  isActive: (view: Window) => boolean;
  /** Whether the picker also works inside this iframe. If not, the iframe itself is picked. */
  canEnter: (frame: Element) => boolean;
  onHover: (element: Element) => void;
  onPick: (element: Element, point: Point) => void;
  onCancel: () => void;
  signal: AbortSignal;
}

export interface Picker {
  /** Listens in a window. May be called again for the same one. */
  attach(view: Window): void;
  start(): void;
  stop(): void;
  isRunning(): boolean;
  /**
   * Whether the pointer can be in this frame. A message from a frame takes a moment, and by then
   * the pointer may be over something else.
   */
  mayBeOver(frame: Element): boolean;
}

/**
 * Picker mode (T4): highlights what is under the pointer, and a click selects it without
 * activating it.
 */
export function createPicker(input: PickerInput): Picker {
  let running = false;
  let hovered: Element | null = null;
  /** The last element under the pointer. For a frame we can enter, that is the frame itself. */
  let latest: Element | null = null;
  let shield: Shield | null = null;
  let clickTimer: ReturnType<typeof setTimeout> | undefined;

  const onPointer = guarded((event: MouseEvent) => {
    if (!running || !isOurs(event)) return;
    const isMove = event.type === "pointermove" || event.type === "pointerover";
    if (!isMove && event.button !== 0) return;

    // The pointer comes from another page, where something else was highlighted meanwhile.
    if (event.type === "pointerover" && !event.relatedTarget) hovered = null;

    const element = targetOf(event);
    if (isMove) {
      if (element) hover(element);
      return;
    }

    event.stopImmediatePropagation();
    // Stops text selection, opening a select and following a link. Preventing pointerdown
    // would also cancel the click we are waiting for in some browsers.
    if (event.type === "mousedown" || event.type === "click") event.preventDefault();
    if (!element) return;

    const point = { x: event.clientX, y: event.clientY };
    if (event.type === "click") pick(element, point);
    // Disabled controls get pointer events but never a click.
    if (event.type === "pointerup") {
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => pick(element, point), CLICK_WAIT_MS);
    }
  });

  const onKeyDown = guarded((event: KeyboardEvent) => {
    if (!running || !isOurs(event) || event.key !== "Escape") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    stop();
    input.onCancel();
  });

  function isOurs(event: Event): boolean {
    try {
      return input.isActive(windowOf(event.composedPath()[0] as Element));
    } catch {
      // The frame changed document.domain after we attached, so it is off limits now (L7).
      return false;
    }
  }

  /** The element under the pointer, or the iframe when our shield covers it. */
  function targetOf(event: MouseEvent): Element | null {
    if (!shield) return event.composedPath()[0] as Element;
    const rect = rectOf(shield.frame);
    const isOverFrame =
      rect &&
      event.clientX >= rect.x &&
      event.clientX < rect.x + rect.width &&
      event.clientY >= rect.y &&
      event.clientY < rect.y + rect.height;
    // The frame may have connected since we covered it.
    if (isOverFrame && !input.canEnter(shield.frame)) return shield.frame;
    removeShield();
    return null;
  }

  function hover(element: Element): void {
    latest = element;
    const name = read(element, "localName");
    if (name === "iframe" || name === "frame") {
      // The frame reports what is under the pointer itself.
      if (input.canEnter(element)) {
        hovered = null;
        return;
      }
      // A click in this frame would never reach us, so cover it.
      shield ??= openShield(element);
    }
    if (element === hovered) return;
    hovered = element;
    input.onHover(element);
  }

  function pick(element: Element, point: Point): void {
    if (!running) return;
    stop();
    input.onPick(element, point);
  }

  function removeShield(): void {
    shield?.close();
    shield = null;
  }

  function stop(): void {
    running = false;
    hovered = null;
    latest = null;
    clearTimeout(clickTimer);
    removeShield();
  }

  input.signal.addEventListener("abort", stop);

  return {
    attach(view) {
      const options = { capture: true, signal: input.signal };
      for (const type of POINTER_EVENTS) view.addEventListener(type, onPointer, options);
      view.addEventListener("keydown", onKeyDown, options);
    },
    start() {
      running = true;
    },
    stop,
    isRunning: () => running,
    mayBeOver: (frame) => !latest || latest === frame,
  };
}

/** A point on the element for when there was no click, such as with openFor() (T5). */
export function pointOn(element: Element): Point {
  const rect = rectOf(element);
  const view = read(documentOf(element), "defaultView") as Window;
  if (!rect) return { x: 0, y: 0 };
  return {
    x: Math.min(Math.max(0, rect.x), view.innerWidth),
    y: Math.min(Math.max(0, rect.y + rect.height), view.innerHeight),
  };
}
