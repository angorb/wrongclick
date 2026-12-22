import type { Rect } from "../frames/geometry";
import { create } from "./dom";
import type { Surface } from "./surface";

/**
 * Draws a frame around the selected element without touching the element (U4). `getRect`
 * returns where it is now, or null when it is gone.
 */
export function showHighlight({ doc, dialog, signal }: Surface, getRect: () => Rect | null): void {
  const view = doc.defaultView as Window;
  const highlight = create(doc, "div", { class: "highlight" });
  dialog.prepend(highlight);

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
