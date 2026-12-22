import { findDisplayWindow, type Point, pointFromFrame, pointInWindow } from "./frames/geometry";
import { parseMessage, post } from "./frames/messages";
import { trackFrames } from "./frames/tracker";
import { claimEvent, isTriggered } from "./trigger";
import { type OpenMenu, openMenu } from "./ui/root";

export interface InitOptions {
  frames?: {
    /** Exact origins of cross-origin frames that may call connectFrame(). */
    allowedOrigins?: string[];
  };
}

export interface WrongclickInstance {
  destroy(): void;
}

export function init(options: InitOptions = {}): WrongclickInstance {
  const allowedOrigins = options.frames?.allowedOrigins ?? [];
  const root = window;
  const controller = new AbortController();
  const { signal } = controller;
  const connectedFrames = new Map<Window, string>();
  let menu: OpenMenu | null = null;

  /** Opens the menu for a click at `point` in the window `clicked`. */
  function open(clicked: Window, point: Point): void {
    const display = findDisplayWindow(clicked, root);
    menu?.close();
    menu = openMenu(display.document, pointInWindow(clicked, display, point));
  }

  function onContextMenu(event: MouseEvent): void {
    if (!isTriggered(event)) return;
    const target = event.composedPath()[0] as Element;
    claimEvent(event);
    open(target.ownerDocument.defaultView as Window, { x: event.clientX, y: event.clientY });
  }

  function onMessage(event: MessageEvent): void {
    if (!allowedOrigins.includes(event.origin)) return;
    const message = parseMessage(event.data);
    const receiver = event.currentTarget as Window;
    const frame = findFrame(receiver.document, event.source);
    if (!message || !frame) return;
    const source = event.source as Window;

    if (message.type === "hello") {
      connectedFrames.set(source, event.origin);
      post(source, event.origin, { type: "ready" });
    }
    if (message.type === "open") {
      open(receiver, pointFromFrame(frame, message.point));
      post(source, event.origin, { type: "opened" });
    }
  }

  trackFrames(
    root,
    (view) => {
      view.addEventListener("contextmenu", onContextMenu, { capture: true, signal });
      view.addEventListener("message", onMessage, { signal });
    },
    signal,
  );

  return {
    destroy() {
      menu?.close();
      for (const [frame, origin] of connectedFrames) post(frame, origin, { type: "bye" });
      controller.abort();
    },
  };
}

function findFrame(doc: Document, source: MessageEventSource | null): Element | undefined {
  return [...doc.querySelectorAll("iframe, frame")].find(
    (frame) => (frame as HTMLIFrameElement).contentWindow === source,
  );
}
