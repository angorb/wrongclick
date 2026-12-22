import { capturePage } from "./capture/page";
import { captureTarget } from "./capture/target";
import { type InitOptions, resolveConfig } from "./config";
import {
  findDisplayWindow,
  type Point,
  pointFromFrame,
  pointInWindow,
  rectInWindow,
} from "./frames/geometry";
import { parseMessage, post } from "./frames/messages";
import { trackFrames } from "./frames/tracker";
import { type ReportSession, startSession } from "./report-session";
import { read, windowOf } from "./safe-dom";
import { createTrigger } from "./trigger";

export interface WrongclickInstance {
  destroy(): void;
}

export function init(options: InitOptions): WrongclickInstance {
  const config = resolveConfig(options);
  const root = window;
  const controller = new AbortController();
  const { signal } = controller;
  const connectedFrames = new Map<Window, string>();
  let session: ReportSession | null = null;

  /** Opens the menu for `element`, with the pointer at `point` in the element's window. */
  function open(element: Element, point: Point): void {
    // Never replace a form the user has written in (U7).
    if (session?.isOpen() && session.hasText()) return;
    session?.close();

    const view = windowOf(element);
    const display = findDisplayWindow(view, root);
    session = startSession(config, {
      doc: display.document,
      point: pointInWindow(view, display, point),
      capturedAt: new Date(),
      page: capturePage(root),
      target: captureTarget(element, root, config.capture),
      getRect: () => {
        if (!read(element, "isConnected")) return null;
        const rect = read(element, "getBoundingClientRect").call(element);
        return rectInWindow(view, display, rect);
      },
    });
  }

  const listenForTrigger = createTrigger(
    () => true,
    (event, target) => open(target, { x: event.clientX, y: event.clientY }),
    signal,
  );

  function onMessage(event: MessageEvent): void {
    if (!config.frames.allowedOrigins.includes(event.origin)) return;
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
      // Until frames send their own element (milestone 4), this reports the iframe itself.
      open(frame, pointFromFrame(frame, message.point));
      post(source, event.origin, { type: "opened" });
    }
  }

  trackFrames(
    root,
    (view) => {
      listenForTrigger(view);
      view.addEventListener("message", onMessage, { signal });
    },
    signal,
  );

  return {
    destroy() {
      session?.close();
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
