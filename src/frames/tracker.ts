/**
 * Attaches to a window and to every same-origin frame below it, including frames that are
 * nested, added later, navigating (F1) or rewritten with document.write() (L8).
 *
 * `attach` runs for each window and may run again for the same one, so it must only add
 * listeners that are the same function every time. The browser ignores the repeats.
 */
export function trackFrames(
  root: Window,
  attach: (view: Window) => void,
  signal: AbortSignal,
): void {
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
    if (view !== root) rewriteObserver.observe(doc, { childList: true });

    for (const frame of doc.querySelectorAll("iframe, frame")) attachFrame(frame);
  }

  function attachFrame(frame: Element): void {
    // contentDocument is null for every frame the browser doesn't let us into (L7).
    const view = (frame as HTMLIFrameElement).contentDocument?.defaultView;
    if (view) attachWindow(view);
  }

  function onFrameEvent(event: Event): void {
    const target = event.composedPath()[0] as Element;
    if (target.localName === "iframe" || target.localName === "frame") attachFrame(target);
  }

  attachWindow(root);
}
