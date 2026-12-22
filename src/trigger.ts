import type { ShouldTrigger, TriggerOptions } from "./config";
import { guarded, warn } from "./log";
import { windowOf } from "./safe-dom";
import { UI_TAG } from "./ui/shadow";

/** Old context menu plugins open on these instead of on `contextmenu`. */
const MOUSE_EVENTS = ["pointerdown", "mousedown", "pointerup", "mouseup", "auxclick"] as const;

export interface TriggerInput {
  /** Whether right-clicks in this window are for us at all. */
  isActive: (view: Window) => boolean;
  getOptions: () => Required<TriggerOptions>;
  shouldTrigger: ShouldTrigger | undefined;
  onTrigger: (event: MouseEvent, element: Element) => void;
  signal: AbortSignal;
}

/**
 * Returns a function that starts listening for the trigger in a window. It may be called
 * again for the same window. A right-click that isn't ours passes through unchanged (T7).
 */
export function createTrigger({
  isActive,
  getOptions,
  shouldTrigger,
  onTrigger,
  signal,
}: TriggerInput): (view: Window) => void {
  function isOurs(event: MouseEvent): boolean {
    const element = event.composedPath()[0] as Element;
    try {
      if (!isActive(windowOf(element))) return false;
    } catch {
      // The frame changed document.domain after we attached, so it is off limits now (L7).
      return false;
    }
    if (isInOwnUi(event) || !matchesMode(event, getOptions())) return false;
    try {
      return !shouldTrigger || Boolean(shouldTrigger(event, element));
    } catch (error) {
      warn("shouldTrigger failed, so this right-click is left alone.", error);
      return false;
    }
  }

  const onContextMenu = guarded((event: MouseEvent) => {
    if (!isOurs(event)) return;
    // No native menu, and no host menu either.
    event.preventDefault();
    event.stopImmediatePropagation();
    onTrigger(event, event.composedPath()[0] as Element);
  });

  const hideFromHost = guarded((event: MouseEvent) => {
    if (event.button !== 2) return;
    if (isInOwnUi(event)) {
      // The menu can open before the button is released, so the rest of the click lands on it.
      event.stopImmediatePropagation();
    } else if (isOurs(event)) {
      event.stopImmediatePropagation();
      // Otherwise the click moves the focus, and we couldn't give it back afterwards.
      if (event.type === "mousedown") event.preventDefault();
    }
  });

  return (view) => {
    // The window's capture phase comes before every handler on the page itself (L6).
    view.addEventListener("contextmenu", onContextMenu, { capture: true, signal });
    for (const type of MOUSE_EVENTS) {
      view.addEventListener(type, hideFromHost, { capture: true, signal });
    }
  };
}

function matchesMode(event: MouseEvent, { mode, modifier }: Required<TriggerOptions>): boolean {
  if (mode === "picker") return false;
  const isHeld = { alt: event.altKey, ctrl: event.ctrlKey, shift: event.shiftKey }[modifier];
  return mode === "always" ? !isHeld : isHeld;
}

/** A right-click in our own form gives the normal menu, for pasting and spell checking. */
export function isInOwnUi(event: Event): boolean {
  return event.composedPath().some((node) => (node as Element).localName === UI_TAG);
}
