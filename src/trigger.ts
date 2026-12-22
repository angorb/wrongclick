import { windowOf } from "./safe-dom";
import { UI_TAG } from "./ui/surface";

/** Old context menu plugins open on these instead of on `contextmenu`. */
const MOUSE_EVENTS = ["pointerdown", "mousedown", "pointerup", "mouseup", "auxclick"] as const;

/** Decides whether a right-click is ours. Only the default Alt trigger exists so far (T2). */
function isTriggered(event: MouseEvent): boolean {
  return event.altKey && !isInOwnUi(event);
}

/** A right-click in our own form gives the normal menu, for pasting and spell checking. */
function isInOwnUi(event: Event): boolean {
  return event.composedPath().some((node) => (node as Element).localName === UI_TAG);
}

/**
 * Returns a function that starts listening for the trigger in a window. It may be called
 * again for the same window. When `isActive` returns false, the event passes through unchanged.
 */
export function createTrigger(
  isActive: (view: Window) => boolean,
  onTrigger: (event: MouseEvent, target: Element) => void,
  signal: AbortSignal,
): (view: Window) => void {
  function isOurs(event: MouseEvent): boolean {
    try {
      return isActive(windowOf(event.composedPath()[0] as Element));
    } catch {
      // The frame changed document.domain after we attached, so it is off limits now (L7).
      return false;
    }
  }

  function onContextMenu(event: MouseEvent): void {
    if (!isOurs(event) || !isTriggered(event)) return;
    // No native menu, and no host menu either (T7).
    event.preventDefault();
    event.stopImmediatePropagation();
    onTrigger(event, event.composedPath()[0] as Element);
  }

  function hideFromHost(event: MouseEvent): void {
    if (event.button !== 2 || !isOurs(event)) return;
    if (isTriggered(event)) {
      event.stopImmediatePropagation();
      // Otherwise the click moves the focus, and we couldn't give it back afterwards.
      if (event.type === "mousedown") event.preventDefault();
    } else if (isInOwnUi(event)) {
      // The menu can open before the button is released, so the rest of the click lands on it.
      event.stopImmediatePropagation();
    }
  }

  return (view) => {
    // The window's capture phase comes before every handler on the page itself (L6).
    view.addEventListener("contextmenu", onContextMenu, { capture: true, signal });
    for (const type of MOUSE_EVENTS) {
      view.addEventListener(type, hideFromHost, { capture: true, signal });
    }
  };
}
