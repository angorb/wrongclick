export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}

/**
 * Converts a point inside a frame to the coordinates of the document that holds the frame.
 * Handles the frame's border and padding, and frames resized with a CSS scale.
 */
export function pointFromFrame(frame: Element, point: Point): Point {
  const element = frame as HTMLElement;
  const rect = element.getBoundingClientRect();
  const style = (element.ownerDocument.defaultView as Window).getComputedStyle(element);
  const scaleX = rect.width / element.offsetWidth || 1;
  const scaleY = rect.height / element.offsetHeight || 1;
  const insetX = element.clientLeft + (Number.parseFloat(style.paddingLeft) || 0);
  const insetY = element.clientTop + (Number.parseFloat(style.paddingTop) || 0);

  return {
    x: rect.left + (insetX + point.x) * scaleX,
    y: rect.top + (insetY + point.y) * scaleY,
  };
}

/** Converts a point through every same-origin ancestor frame, from `from` up to `to`. */
export function pointInWindow(from: Window, to: Window, point: Point): Point {
  let current = from;
  let result = point;
  while (current !== to && current.frameElement) {
    result = pointFromFrame(current.frameElement, result);
    current = current.parent;
  }
  return result;
}

/** A rectangle in `from`, converted to the coordinates of `to`. */
export function rectInWindow(from: Window, to: Window, rect: DOMRect): Rect {
  const start = pointInWindow(from, to, { x: rect.left, y: rect.top });
  const end = pointInWindow(from, to, { x: rect.right, y: rect.bottom });
  return { x: start.x, y: start.y, width: end.x - start.x, height: end.y - start.y };
}

function showsFrameset(view: Window): boolean {
  return view.document.body?.localName === "frameset";
}

/**
 * Finds the window that shows the UI for a click in `clicked`. That is `root`, the window that
 * called init(), except in frameset pages: they can't display UI themselves, so the outermost
 * frame with a normal page is used (L1).
 */
export function findDisplayWindow(clicked: Window, root: Window): Window {
  let display = clicked;
  let current = clicked;
  while (current !== root) {
    current = current.parent;
    if (!showsFrameset(current)) display = current;
  }
  return display;
}
