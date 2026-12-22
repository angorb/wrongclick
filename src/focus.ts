import { documentOf, read, windowOf } from "./safe-dom";

/**
 * Remembers what has the focus in `root`, looking into same-origin frames and open shadow
 * roots, and returns a function that gives it back. Closing a modal dialog also restores the
 * focus, but browsers forget which field was focused inside a frame.
 */
export function rememberFocus(root: Window): () => void {
  let focused = read(root.document, "activeElement");
  while (focused) {
    const inner =
      read(focused, "shadowRoot")?.activeElement ??
      (focused as HTMLIFrameElement).contentDocument?.activeElement;
    if (!inner) break;
    focused = inner;
  }

  return () => {
    if (!focused || !windowOf(focused)) return;
    if (focused !== read(documentOf(focused), "body")) {
      read(focused as HTMLElement, "focus")?.call(focused, { preventScroll: true });
    } else if (windowOf(focused) !== root) {
      // Nothing specific had the focus, but the frame did, and it may have keyboard shortcuts.
      windowOf(focused).focus();
    }
  };
}
