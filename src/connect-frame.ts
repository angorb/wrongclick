import { type CaptureOptions, resolveCapture } from "./capture/options";
import { captureForParent } from "./capture/target";
import { rememberFocus } from "./focus";
import { pointInWindow, rectInWindow, visiblePart } from "./frames/geometry";
import { type FrameMessage, parseMessage, post } from "./frames/messages";
import { claimDocument, isOwnedByInner, releaseDocument } from "./frames/ownership";
import { trackFrames } from "./frames/tracker";
import { isExactOrigin, type Rule, resolveOptions } from "./options";
import { rectOf, windowOf } from "./safe-dom";
import { createTrigger } from "./trigger";

export interface ConnectFrameOptions {
  /** Exact origin of the page around this frame, such as "https://erp.example.internal". */
  parentOrigin: string;
  /** What may be captured in this frame. The parent's own settings don't apply here. */
  capture?: CaptureOptions;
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
  capture: [(value) => typeof value === "object", "an object"],
};

/** Connects a cross-origin frame to the page that called init(). */
export function connectFrame(options: ConnectFrameOptions): FrameConnection {
  const defaults: Required<ConnectFrameOptions> = { parentOrigin: "", capture: {} };
  const resolved = resolveOptions("", options ?? {}, defaults, RULES);
  const { parentOrigin } = resolved;
  if (!parentOrigin) throw new Error(`[wrongclick] parentOrigin must be ${ORIGIN_HELP}.`);
  const capture = resolveCapture(resolved.capture);

  const root = window;
  const controller = new AbortController();
  const { signal } = controller;
  let connected = false;
  let lastHello = Number.NEGATIVE_INFINITY;
  let replyTimer: number | undefined;
  let restoreFocus: (() => void) | undefined;

  function send(message: FrameMessage): void {
    post(root.parent, parentOrigin, message);
  }

  function setConnected(value: boolean): void {
    connected = value;
    clearTimeout(replyTimer);
    // An unconnected frame of the same origin is still handled by the parent directly.
    if (value) claimDocument(root.document);
    else releaseDocument(root.document);
  }

  /** The parent may call init() after this frame loads, so ask again when the pointer comes. */
  function askAgain(): void {
    if (connected || performance.now() - lastHello < HELLO_INTERVAL_MS) return;
    lastHello = performance.now();
    send({ type: "hello" });
  }

  function onMessage(event: MessageEvent): void {
    if (event.origin !== parentOrigin || !isAncestor(event.source, root)) return;
    const message = parseMessage(event.data);
    if (message?.type === "ready") setConnected(true);
    if (message?.type === "bye") setConnected(false);
    if (message?.type === "opened") clearTimeout(replyTimer);
    if (message?.type === "closed") restoreFocus?.();
  }

  function onTrigger(event: MouseEvent, element: Element): void {
    restoreFocus = rememberFocus(root);
    const view = windowOf(element);
    const rect = rectOf(element);
    const rectInPage = rect && rectInWindow(view, root, rect);
    send({
      type: "open",
      point: pointInWindow(view, root, { x: event.clientX, y: event.clientY }),
      rect: rectInPage && visiblePart(root, rectInPage),
      target: captureForParent(element, root, capture),
    });
    clearTimeout(replyTimer);
    replyTimer = root.setTimeout(() => setConnected(false), REPLY_TIMEOUT_MS);
  }

  // Without a parent there is nothing to replace the native menu, so leave it alone (F7).
  const listenForTrigger = createTrigger(
    (view) => connected && !isOwnedByInner(view, root),
    onTrigger,
    signal,
  );

  // Opened on its own instead of in a frame: there is no parent to connect to.
  if (root.parent !== root) {
    root.addEventListener("message", onMessage, { signal });
    trackFrames({
      root,
      includeFrames: true,
      attach: (view) => {
        listenForTrigger(view);
        view.addEventListener("pointerover", askAgain, { capture: true, signal });
      },
      signal,
    });
    send({ type: "hello" });
  }

  return {
    destroy() {
      controller.abort();
      setConnected(false);
    },
  };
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
