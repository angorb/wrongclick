import { type CaptureOptions, resolveCapture } from "./capture/options";
import { captureForParent } from "./capture/target";
import type { ShouldTrigger, TriggerOptions } from "./config";
import { rememberFocus } from "./focus";
import { type Point, pointInWindow, type Rect, rectInWindow, visiblePart } from "./frames/geometry";
import { type FrameMessage, parseMessage, post } from "./frames/messages";
import { claimForParent, isOwnedByInner, releaseDocument } from "./frames/ownership";
import { trackFrames } from "./frames/tracker";
import { guarded } from "./log";
import { isExactOrigin, isFunction, isObject, type Rule, resolveOptions } from "./options";
import { createPicker } from "./picker";
import { rectOf, windowOf } from "./safe-dom";
import { createTrigger } from "./trigger";

export interface ConnectFrameOptions {
  /** Exact origin of the page around this frame, such as "https://erp.example.internal". */
  parentOrigin: string;
  /** What may be captured in this frame. The parent's own settings don't apply here. */
  capture?: CaptureOptions;
  /** Return false to leave a right-click in this frame alone. */
  shouldTrigger?: ShouldTrigger;
}

export interface FrameConnection {
  destroy(): void;
}

/** How long the parent may take to confirm that it opened the menu (F7). */
const REPLY_TIMEOUT_MS = 1000;
/** How often to look for a parent that hasn't answered yet. */
const HELLO_INTERVAL_MS = 1000;

const ORIGIN_HELP =
  'the exact origin of the page around this frame, without a path, such as "https://erp.example.internal"';

const RULES: Record<keyof ConnectFrameOptions, Rule> = {
  parentOrigin: [isExactOrigin, ORIGIN_HELP],
  capture: [isObject, "an object"],
  shouldTrigger: [isFunction, "a function"],
};

/** Connects a cross-origin frame to the page that called init(). */
export function connectFrame(options: ConnectFrameOptions): FrameConnection {
  const defaults: ConnectFrameOptions = { parentOrigin: "" };
  const resolved = resolveOptions("", options ?? {}, defaults, RULES);
  const { parentOrigin, shouldTrigger } = resolved;
  if (!parentOrigin) throw new Error(`[wrongclick] parentOrigin must be ${ORIGIN_HELP}.`);
  const capture = resolveCapture(resolved.capture);

  const root = window;
  const controller = new AbortController();
  const { signal } = controller;
  /** How the parent wants to be triggered, or null while there is no connection. */
  let trigger: Required<TriggerOptions> | null = null;
  let lastHello = Number.NEGATIVE_INFINITY;
  let replyTimer: ReturnType<typeof setTimeout> | undefined;
  let restoreFocus: (() => void) | undefined;

  function send(message: FrameMessage): void {
    post(root.parent, parentOrigin, message);
  }

  function connect(newTrigger: Required<TriggerOptions>): void {
    // A page with its own init() handles its own right-clicks (F8).
    if (trigger || claimForParent(root.document, destroy)) trigger = newTrigger;
  }

  function disconnect(): void {
    clearTimeout(replyTimer);
    picker.stop();
    // From here on, a parent of the same origin handles this frame directly.
    if (trigger) releaseDocument(root.document);
    trigger = null;
  }

  /** The parent may call init() after this frame loads, so ask again when the pointer comes. */
  function askAgain(): void {
    if (trigger || performance.now() - lastHello < HELLO_INTERVAL_MS) return;
    lastHello = performance.now();
    send({ type: "hello" });
  }

  const onMessage = guarded((event: MessageEvent) => {
    if (event.origin !== parentOrigin || !isAncestor(event.source, root)) return;
    const message = parseMessage(event.data);
    switch (message?.type) {
      case "ready":
        connect(message.trigger);
        break;
      case "bye":
        disconnect();
        break;
      case "opened":
        clearTimeout(replyTimer);
        break;
      case "closed":
        restoreFocus?.();
        break;
      case "pick":
        if (trigger) picker.start();
        break;
      case "unpick":
        picker.stop();
        break;
    }
  });

  /** Where the element is in this page, as far as it is visible. */
  function visibleRectOf(element: Element): Rect | null {
    const rect = rectOf(element);
    const rectInPage = rect && rectInWindow(windowOf(element), root, rect);
    return rectInPage && visiblePart(root, rectInPage);
  }

  function openInParent(element: Element, point: Point): void {
    restoreFocus = rememberFocus(root);
    send({
      type: "open",
      point: pointInWindow(windowOf(element), root, point),
      rect: visibleRectOf(element),
      target: captureForParent(element, root, capture),
    });
    clearTimeout(replyTimer);
    replyTimer = setTimeout(disconnect, REPLY_TIMEOUT_MS);
  }

  // Without a parent there is nothing to replace the native menu, so leave it alone (F7).
  const isOurs = (view: Window) => trigger !== null && !isOwnedByInner(view, root);

  const listenForTrigger = createTrigger({
    isActive: isOurs,
    getOptions: () => trigger as Required<TriggerOptions>,
    shouldTrigger,
    onTrigger: (event, element) => openInParent(element, { x: event.clientX, y: event.clientY }),
    signal,
  });

  const picker = createPicker({
    isActive: isOurs,
    canEnter: (frame) => {
      const inner = (frame as HTMLIFrameElement).contentDocument?.defaultView;
      return Boolean(inner) && isOurs(inner as Window);
    },
    onHover: (element) => send({ type: "hover", rect: visibleRectOf(element) }),
    onPick: openInParent,
    onCancel: () => send({ type: "cancel" }),
    signal,
  });

  // Opened on its own instead of in a frame: there is no parent to connect to.
  if (root.parent !== root) {
    root.addEventListener("message", onMessage, { signal });
    trackFrames({
      root,
      includeFrames: true,
      attach: (view) => {
        listenForTrigger(view);
        picker.attach(view);
        view.addEventListener("pointerover", askAgain, { capture: true, signal });
      },
      signal,
    });
    send({ type: "hello" });
  }

  function destroy(): void {
    disconnect();
    controller.abort();
  }
  return { destroy };
}

/**
 * The page that called init() can be further up than the direct parent, when same-origin
 * frames are in between. It listens in all of them, but its answers come from its own window.
 */
function isAncestor(source: MessageEventSource | null, view: Window): boolean {
  for (let current = view; current !== current.parent; current = current.parent) {
    if (current.parent === source) return true;
  }
  return false;
}
