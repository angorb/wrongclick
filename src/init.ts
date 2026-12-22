import { capturePage } from "./capture/page";
import { type CapturedTarget, captureTarget, targetFromFrame } from "./capture/target";
import {
  CONTEXT_HELP,
  type ContextOption,
  type InitOptions,
  isContext,
  resolveConfig,
} from "./config";
import { rememberFocus } from "./focus";
import { createConnections, type OpenReply } from "./frames/connections";
import { findDisplay } from "./frames/display";
import {
  type Point,
  pointFromFrame,
  pointInWindow,
  type Rect,
  rectFromFrame,
  rectInWindow,
} from "./frames/geometry";
import type { OpenMessage } from "./frames/messages";
import { claimDocument, isInside, isOwnedByInner, releaseDocument } from "./frames/ownership";
import { trackFrames } from "./frames/tracker";
import { guarded, warn } from "./log";
import { createPicker, pointOn } from "./picker";
import { type ReportSession, startSession } from "./report-session";
import { isElement, read, rectOf, windowOf } from "./safe-dom";
import { createTrigger } from "./trigger";
import { openHighlightOverlay } from "./ui/highlight";

export interface WrongclickInstance {
  /** Opens the menu for an element, in every trigger mode. */
  openFor(element: Element): void;
  /** Lets the user point at an element, in every trigger mode. Esc cancels. */
  startPicker(): void;
  /** Replaces the `context` option. */
  setContext(context: ContextOption): void;
  enable(): void;
  /** Leaves every right-click alone until enable(). A form that is open stays open. */
  disable(): void;
  /** Removes every listener and element. */
  destroy(): void;
}

/** Where the menu opens when the selected element is in another frame of a frameset. */
const ELSEWHERE: Point = { x: 24, y: 24 };

export function init(options: InitOptions): WrongclickInstance {
  const config = resolveConfig(options);
  const root = window;
  const controller = new AbortController();
  const { signal } = controller;
  let isEnabled = true;
  let context = config.context;
  let session: ReportSession | null = null;
  let hoverHighlight: AbortController | null = null;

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
    stopPickingEverywhere();
    if (hasUnsentText()) return;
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
      getContext: () => context,
      onClose: () => {
        restoreFocus();
        onClose?.();
      },
    });
  }

  /** A form the user has written in is never replaced (U7). */
  function hasUnsentText(): boolean {
    return Boolean(session?.isOpen() && session.hasText());
  }

  function openForElement(element: Element, point: Point): void {
    const target = captureTarget(element, root, config.capture);
    open(windowOf(element), point, target, () => rectOf(element));
  }

  function openFromFrame(
    receiver: Window,
    frame: Element,
    message: OpenMessage,
    reply: OpenReply,
  ): void {
    const { point, rect } = message;
    const target = targetFromFrame(frame, message.target, root);
    const getRect = () => rect && positionFromFrame(frame, rect);
    open(receiver, pointFromFrame(frame, point), target, getRect, () => reply("closed"));
    reply("opened");
  }

  function positionFromFrame(frame: Element, rect: Rect): Rect | null {
    return read(frame, "isConnected") ? rectFromFrame(frame, rect) : null;
  }

  function showHover(view: Window, getRect: () => Rect | null): void {
    hoverHighlight?.abort();
    const display = findDisplay(view, root);
    if (!display || display.isElsewhere) return;
    hoverHighlight = new AbortController();
    openHighlightOverlay(
      display.view.document,
      config.theme,
      () => {
        const rect = getRect();
        return rect && rectInWindow(view, display.view, rect);
      },
      hoverHighlight.signal,
    );
  }

  function stopPicking(): void {
    if (picker.isRunning()) picker.stop();
    if (!hoverHighlight) return;
    hoverHighlight.abort();
    hoverHighlight = null;
  }

  const isOurs = (view: Window) => isEnabled && !isOwnedByInner(view, root);

  const listenForTrigger = createTrigger({
    isActive: isOurs,
    getOptions: () => config.trigger,
    shouldTrigger: config.shouldTrigger,
    onTrigger: (event, element) => {
      openForElement(element, { x: event.clientX, y: event.clientY });
    },
    signal,
  });

  const connections = createConnections({
    allowedOrigins: config.frames.allowedOrigins,
    findFrame: (doc, source) => tracker.findFrame(doc, source),
    getTrigger: () => config.trigger,
    // Without a window to show the menu, let the frame keep its native one (F7).
    canAnswer: (receiver) => isEnabled && findDisplay(receiver, root) !== null,
    isPicking: () => picker.isRunning(),
    onOpen: openFromFrame,
    onHover: (receiver, frame, rect) => {
      if (!picker.mayBeOver(frame)) return;
      showHover(receiver, () => rect && positionFromFrame(frame, rect));
    },
    onCancelPicking: stopPickingEverywhere,
  });

  const picker = createPicker({
    isActive: isOurs,
    canEnter: (frame) => {
      if (connections.isConnected(frame)) return true;
      const inner = (frame as HTMLIFrameElement).contentDocument?.defaultView;
      return Boolean(inner) && config.frames.sameOrigin && isOurs(inner as Window);
    },
    onHover: (element) => showHover(windowOf(element), () => rectOf(element)),
    onPick: (element, point) => {
      stopPickingEverywhere();
      openForElement(element, point);
    },
    onCancel: stopPickingEverywhere,
    signal,
  });

  function stopPickingEverywhere(): void {
    stopPicking();
    connections.setPicking(false);
  }

  claimDocument(root.document, () => instance.destroy());
  const tracker = trackFrames({
    root,
    includeFrames: config.frames.sameOrigin,
    attach: (view) => {
      listenForTrigger(view);
      picker.attach(view);
      view.addEventListener("message", connections.onMessage, { signal });
      session?.restoreIn(view);
    },
    signal,
  });

  const instance: WrongclickInstance = {
    openFor: guarded((element: Element) => {
      if (signal.aborted || !isEnabled) return;
      const isOnPage =
        element &&
        isElement(element) &&
        read(element, "isConnected") &&
        isInside(windowOf(element), root);
      if (!isOnPage) {
        warn("openFor() needs an element that is on this page or in one of its frames.");
        return;
      }
      openForElement(element, pointOn(element));
    }),
    startPicker: guarded(() => {
      if (signal.aborted || !isEnabled || hasUnsentText()) return;
      session?.close();
      picker.start();
      connections.setPicking(true);
    }),
    setContext(newContext) {
      if (isContext(newContext)) context = newContext;
      else warn(`setContext() needs ${CONTEXT_HELP}. The old context stays in use.`);
    },
    enable() {
      if (signal.aborted || isEnabled) return;
      isEnabled = true;
      connections.setEnabled(true);
    },
    disable() {
      if (signal.aborted || !isEnabled) return;
      stopPickingEverywhere();
      isEnabled = false;
      connections.setEnabled(false);
    },
    destroy() {
      if (signal.aborted) return;
      stopPickingEverywhere();
      session?.close();
      connections.setEnabled(false);
      controller.abort();
      releaseDocument(root.document);
    },
  };
  return instance;
}
