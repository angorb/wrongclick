import type { Theme } from "../config";
import type { Rect } from "../frames/geometry";
import { create } from "./dom";
import { createShadow } from "./shadow";

export type GetRect = () => Rect | null;

/**
 * Draws a frame around the selected element without touching the element (U4). `getRect`
 * returns where it is now, or null when it is gone.
 */
export function showHighlight(container: HTMLElement, getRect: GetRect, signal: AbortSignal): void {
  const doc = container.ownerDocument;
  const view = doc.defaultView as Window;
  const highlight = create(doc, "div", { class: "highlight", part: "highlight" });
  container.prepend(highlight);

  // The page can scroll, animate or redraw while the form is open.
  function follow(): void {
    if (signal.aborted) return;
    const rect = getRect();
    highlight.hidden = !rect;
    if (rect) {
      highlight.style.left = `${rect.x}px`;
      highlight.style.top = `${rect.y}px`;
      highlight.style.width = `${rect.width}px`;
      highlight.style.height = `${rect.height}px`;
    }
    view.requestAnimationFrame(follow);
  }
  follow();
}

/**
 * Shows only the highlight, for picker mode. A popover is drawn above an open host modal, and
 * this one lets every click through to the page.
 */
export function openHighlightOverlay(
  doc: Document,
  theme: Theme,
  getRect: GetRect,
  signal: AbortSignal,
): void {
  const { host, root } = createShadow(doc, theme);
  const overlay = create(doc, "div", { class: "overlay", popover: "manual" });
  root.append(overlay);
  doc.documentElement.append(host);
  overlay.showPopover();
  showHighlight(overlay, getRect, signal);
  signal.addEventListener("abort", () => host.remove());
}
