import { queryAll, read } from "../safe-dom";

/** Frames smaller than this can't show the form in a usable way (L1). */
const MIN_WIDTH = 320;
const MIN_HEIGHT = 320;

export interface Display {
  view: Window;
  /** True when the clicked element is not in this window or in a frame inside it. */
  isElsewhere: boolean;
}

/**
 * Finds the window that shows the UI for a click in `clicked`. That is `root`, the window that
 * called init(), except in a frameset page, which can't display anything itself. There it is
 * the outermost clicked frame with a normal page, or the largest one when that is too small or
 * the click came from a cross-origin frame (L1). Null when no frame can show it.
 */
export function findDisplay(clicked: Window, root: Window): Display | null {
  if (!showsFrameset(root)) return { view: root, isElsewhere: false };

  let own: Window | null = null;
  for (let view = clicked; view !== root; view = view.parent) {
    if (!showsFrameset(view)) own = view;
  }
  if (own && own.innerWidth >= MIN_WIDTH && own.innerHeight >= MIN_HEIGHT) {
    return { view: own, isElsewhere: false };
  }

  let largest = own;
  for (const view of pagesInFrameset(root)) {
    if (!largest || areaOf(view) > areaOf(largest)) largest = view;
  }
  return largest && { view: largest, isElsewhere: largest !== own };
}

function showsFrameset(view: Window): boolean {
  const body = read(view.document, "body");
  return body !== null && read(body, "localName") === "frameset";
}

function areaOf(view: Window): number {
  return view.innerWidth * view.innerHeight;
}

/** Every same-origin window with a normal page in a frameset, including nested framesets. */
function pagesInFrameset(view: Window): Window[] {
  if (!showsFrameset(view)) return [view];
  return queryAll(view.document, "frame").flatMap((frame) => {
    const inner = (frame as HTMLFrameElement).contentDocument?.defaultView;
    return inner ? pagesInFrameset(inner) : [];
  });
}
