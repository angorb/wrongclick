import { capturePage } from "./capture/page";
import { type CapturedTarget, captureTarget, targetFromFrame } from "./capture/target";
import { type InitOptions, resolveConfig } from "./config";
import { rememberFocus } from "./focus";
import { findDisplay } from "./frames/display";
import {
  type Point,
  pointFromFrame,
  pointInWindow,
  type Rect,
  rectFromFrame,
  rectInWindow,
} from "./frames/geometry";
import { type OpenMessage, parseMessage, post } from "./frames/messages";
import { claimDocument, isOwnedByInner, releaseDocument } from "./frames/ownership";
import { trackFrames } from "./frames/tracker";
import { type ReportSession, startSession } from "./report-session";
import { read, rectOf, windowOf } from "./safe-dom";
import { createTrigger } from "./trigger";

export interface WrongclickInstance {
  destroy(): void;
}

/** Where the menu opens when the clicked element is in another frame of a frameset. */
const ELSEWHERE: Point = { x: 24, y: 24 };

export function init(options: InitOptions): WrongclickInstance {
  const config = resolveConfig(options);
  const root = window;
  const controller = new AbortController();
  const { signal } = controller;
  const connectedFrames = new Map<Window, string>();
  let session: ReportSession | null = null;

  /**
   * Opens the menu. `point` and `getRect` use the coordinates of `view`, the innermost window
   * we can reach: the one with the element, or with the cross-origin frame around it.
   */
  function open(
    view: Window,
    point: Point,
    target: CapturedTarget,
    getRect: () => Rect | null,
    onClose?: () => void,
  ): void {
    // Never replace a form the user has written in (U7).
    if (session?.isOpen() && session.hasText()) return;
    session?.close();

    const display = findDisplay(view, root);
    if (!display) return;
    const restoreFocus = rememberFocus(root);
    session = startSession(config, {
      view: display.view,
      point: display.isElsewhere ? ELSEWHERE : pointInWindow(view, display.view, point),
      capturedAt: new Date(),
      page: capturePage(root),
      target,
      getRect: () => {
        const rect = display.isElsewhere ? null : getRect();
        return rect && rectInWindow(view, display.view, rect);
      },
      onClose: () => {
        restoreFocus();
        onClose?.();
      },
    });
  }

  function onTrigger(event: MouseEvent, element: Element): void {
    const point = { x: event.clientX, y: event.clientY };
    const target = captureTarget(element, root, config.capture);
    open(windowOf(element), point, target, () => rectOf(element));
  }

  function onMessage(event: MessageEvent): void {
    if (!config.frames.allowedOrigins.includes(event.origin)) return;
    const message = parseMessage(event.data);
    const receiver = event.currentTarget as Window;
    const frame = tracker.findFrame(receiver.document, event.source);
    if (!message || !frame) return;
    const source = event.source as Window;

    // Without a window to show the menu, let the frame keep its native one (F7).
    if (message.type === "hello" && findDisplay(receiver, root)) {
      for (const known of connectedFrames.keys()) {
        if (known.closed) connectedFrames.delete(known);
      }
      connectedFrames.set(source, event.origin);
      post(source, event.origin, { type: "ready" });
    }
    if (message.type === "open") {
      openFromFrame(receiver, frame, message, () => {
        if (!source.closed) post(source, event.origin, { type: "closed" });
      });
      post(source, event.origin, { type: "opened" });
    }
  }

  function openFromFrame(
    receiver: Window,
    frame: Element,
    message: OpenMessage,
    onClose: () => void,
  ): void {
    const { point, rect } = message;
    const target = targetFromFrame(frame, message.target, root);
    const getRect = () => (rect && read(frame, "isConnected") ? rectFromFrame(frame, rect) : null);
    open(receiver, pointFromFrame(frame, point), target, getRect, onClose);
  }

  const listenForTrigger = createTrigger((view) => !isOwnedByInner(view, root), onTrigger, signal);
  const tracker = trackFrames({
    root,
    includeFrames: config.frames.sameOrigin,
    attach: (view) => {
      listenForTrigger(view);
      view.addEventListener("message", onMessage, { signal });
      session?.restoreIn(view);
    },
    signal,
  });
  claimDocument(root.document);

  return {
    destroy() {
      session?.close();
      for (const [frame, origin] of connectedFrames) post(frame, origin, { type: "bye" });
      controller.abort();
      releaseDocument(root.document);
    },
  };
}
