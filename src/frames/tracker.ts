import { queryAll } from "../safe-dom";

export interface FrameTracker {
  /** Finds the frame element in `doc` that contains the window `source`. */
  findFrame(doc: Document, source: MessageEventSource | null): Element | null;
}

export interface TrackerOptions {
  root: Window;
  /** False to stay out of frames completely. */
  includeFrames: boolean;
  /**
   * Runs for each window, and may run again for the same one. It must only add listeners that
   * are the same function every time, because the browser ignores the repeats.
   */
  attach: (view: Window) => void;
  signal: AbortSignal;
}

/**
 * Attaches to a window and to every same-origin frame below it, including frames that are
 * nested, added later, navigating (F1) or rewritten with document.write() (L8).
 */
export function trackFrames({ root, includeFrames, attach, signal }: TrackerOptions): FrameTracker {
  let lastEntered: Element | null = null;

  // document.open() removes every listener in a document but leaves observers in place.
  const rewriteObserver = new MutationObserver((records) => {
    for (const record of records) {
      const view = (record.target as Document).defaultView;
      if (view) attachWindow(view);
    }
  });
  signal.addEventListener("abort", () => rewriteObserver.disconnect());

  function attachWindow(view: Window): void {
    const doc = view.document;
    attach(view);
    // An iframe's load event doesn't bubble, but it can be captured. This finds frames that
    // were added later or navigated without watching the whole page for changes.
    doc.addEventListener("load", onFrameEvent, { capture: true, signal });
    // Load events don't leave a shadow root, but pointer events do. The pointer always enters
    // a frame before a right-click in it.
    doc.addEventListener("pointerover", onFrameEvent, { capture: true, signal });
    if (!includeFrames) return;
    if (view !== root) rewriteObserver.observe(doc, { childList: true });
    for (const frame of queryAll(doc, "iframe, frame")) attachFrame(frame);
  }

  function attachFrame(frame: Element): void {
    // contentDocument is null for every frame the browser doesn't let us into (L7).
    const view = (frame as HTMLIFrameElement).contentDocument?.defaultView;
    if (view) attachWindow(view);
  }

  function onFrameEvent(event: Event): void {
    try {
      const target = event.composedPath()[0] as Element;
      if (target.localName !== "iframe" && target.localName !== "frame") return;
      if (event.type === "pointerover") lastEntered = target;
      if (includeFrames) attachFrame(target);
    } catch {
      // The document changed document.domain after we attached, so it is off limits now (L7).
    }
  }

  attachWindow(root);

  return {
    findFrame(doc, source) {
      const frames = queryAll(doc, "iframe, frame");
      // A frame inside a shadow root isn't in that list, but the pointer just entered it.
      if (lastEntered?.ownerDocument === doc) frames.push(lastEntered);
      return frames.find((frame) => (frame as HTMLIFrameElement).contentWindow === source) ?? null;
    },
  };
}
