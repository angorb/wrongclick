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

/** Converts a rectangle inside a frame, like pointFromFrame(). */
export function rectFromFrame(frame: Element, rect: Rect): Rect {
  const start = pointFromFrame(frame, rect);
  const end = pointFromFrame(frame, { x: rect.x + rect.width, y: rect.y + rect.height });
  return { x: start.x, y: start.y, width: end.x - start.x, height: end.y - start.y };
}

/**
 * Converts a rectangle in `from` to the coordinates of `to`. Keeps only the part that the
 * frames in between show, or returns null when that is nothing.
 */
export function rectInWindow(from: Window, to: Window, rect: Rect): Rect | null {
  let current = from;
  let result: Rect | null = rect;
  while (result && current !== to && current.frameElement) {
    result = visiblePart(current, result);
    if (result) result = rectFromFrame(current.frameElement, result);
    current = current.parent;
  }
  return result;
}

/** The part of a rectangle that is inside the window's viewport, or null. */
export function visiblePart(view: Window, rect: Rect): Rect | null {
  const x = Math.max(0, rect.x);
  const y = Math.max(0, rect.y);
  const width = Math.min(view.innerWidth, rect.x + rect.width) - x;
  const height = Math.min(view.innerHeight, rect.y + rect.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}
