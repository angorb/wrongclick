import type { Config } from "../config";
import type { Point } from "../frames/geometry";
import { type Announcer, createAnnouncer } from "./announcer";
import { create } from "./dom";
import type { Labels } from "./labels";
import { createShadow } from "./shadow";

/** Events that must not reach the host's own handlers from inside our UI (I4). */
const PRIVATE_EVENTS = [
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
  "click",
  "auxclick",
  "dblclick",
  "contextmenu",
  "keydown",
  "keypress",
  "keyup",
  "beforeinput",
  "input",
  "wheel",
  "touchstart",
  "touchend",
  "cut",
  "copy",
  "paste",
];

export interface Surface {
  doc: Document;
  labels: Labels;
  announcer: Announcer;
  /** Covers the whole viewport. Holds the panel and the highlight. */
  dialog: HTMLDialogElement;
  /** The visible box, placed near the click. */
  panel: HTMLElement;
  /** Aborts right after the surface has closed. */
  signal: AbortSignal;
  /** Called for Esc and for a click outside the panel. */
  onDismiss: () => void;
  /** Replaces what is in the panel. */
  show(...content: Node[]): void;
  /** The same, but keeps the panel from sliding under the pointer when there is little room. */
  showBesidePoint(...content: Node[]): void;
  /** False once the page in this window was replaced or rewritten. */
  isInPage(): boolean;
  close(): void;
}

/**
 * Opens an empty panel in `doc` near `point`.
 *
 * Everything sits in one modal <dialog>. That puts it above any modal the host has open and
 * makes the rest of the page inert, so a host focus trap can't take the focus back (I3).
 */
export function openSurface(
  doc: Document,
  point: Point,
  { labels, theme }: Pick<Config, "labels" | "theme">,
): Surface {
  const view = doc.defaultView as Window & typeof globalThis;
  const controller = new AbortController();
  const { signal } = controller;

  const { host, root } = createShadow(doc, theme);
  // tabindex keeps the focus in the panel after a click on its text, so Esc still reaches us.
  const panel = create(doc, "div", { class: "panel", part: "panel", tabindex: "-1" });
  const announcer = createAnnouncer(doc);
  const dialog = create(doc, "dialog", { "aria-label": labels.dialog }, [
    panel,
    ...announcer.regions,
  ]);
  root.append(dialog);

  let staysBesidePoint = false;

  const surface: Surface = {
    doc,
    labels,
    announcer,
    dialog,
    panel,
    signal,
    onDismiss: close,
    show(...content) {
      staysBesidePoint = false;
      panel.replaceChildren(...content);
      placePanel();
    },
    showBesidePoint(...content) {
      staysBesidePoint = true;
      panel.replaceChildren(...content);
      placePanel();
    },
    isInPage: () => host.isConnected && view.document === doc,
    close,
  };

  function close(): void {
    if (signal.aborted) return;
    announcer.clear();
    dialog.close();
    host.remove();
    controller.abort();
  }

  function placePanel(): void {
    const maxX = dialog.clientWidth - panel.offsetWidth;
    const maxY = dialog.clientHeight - panel.offsetHeight;
    let { x, y } = point;
    if (staysBesidePoint) {
      // Open to the other side of the pointer, as far as there is room.
      if (x > maxX) x -= panel.offsetWidth;
      if (y > maxY) y -= panel.offsetHeight;
    }
    panel.style.left = `${Math.max(0, Math.min(x, maxX))}px`;
    panel.style.top = `${Math.max(0, Math.min(y, maxY))}px`;
  }

  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.isComposing) return;
    // Handling the key ourselves stops Chrome from closing the dialog on its own.
    event.preventDefault();
    surface.onDismiss();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    surface.onDismiss();
  });
  dialog.addEventListener("pointerdown", (event) => {
    if (event.target !== dialog || event.button !== 0) return;
    event.preventDefault();
    surface.onDismiss();
  });
  for (const type of PRIVATE_EVENTS) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }
  takeOverFocus(view, host, panel, signal);

  // The panel changes size with its content, and the dialog with the window.
  const resizeObserver = new view.ResizeObserver(placePanel);
  resizeObserver.observe(panel);
  resizeObserver.observe(dialog);
  signal.addEventListener("abort", () => resizeObserver.disconnect());

  doc.documentElement.append(host);
  dialog.showModal();
  return surface;
}

/**
 * Focus traps listen on the document for focus changes and Tab. The inert page already stops
 * them from moving the focus, but they could still cancel Tab. Listening on the window in the
 * capture phase lets us stop these events before a trap sees them.
 *
 * We also move the focus on Tab ourselves, because Safari skips buttons and checkboxes unless
 * the user changed a setting.
 */
function takeOverFocus(view: Window, host: Element, panel: HTMLElement, signal: AbortSignal): void {
  const shield = (event: Event) => {
    const { type, key, ctrlKey, metaKey, shiftKey, isComposing } = event as KeyboardEvent;
    if (type === "keydown" && key !== "Tab") return;
    if (!event.composedPath().includes(host)) return;
    event.stopImmediatePropagation();
    if (type !== "keydown" || ctrlKey || metaKey || isComposing) return;
    event.preventDefault();
    moveFocus(panel, shiftKey);
  };
  for (const type of ["focus", "focusin", "blur", "focusout", "keydown"]) {
    view.addEventListener(type, shield, { capture: true, signal });
  }
}

/** Focuses the next control in the panel, or the previous one. Starts over at the end. */
function moveFocus(panel: HTMLElement, backwards: boolean): void {
  const root = panel.getRootNode() as ShadowRoot;
  const controls = [
    ...panel.querySelectorAll<HTMLElement>("button, input, textarea, select, summary"),
  ].filter((control) => !control.matches(":disabled") && control.getClientRects().length > 0);
  if (backwards) controls.reverse();

  // Nothing in the list has the focus when the menu just opened. Then this gives the first one.
  const next = controls.indexOf(root.activeElement as HTMLElement) + 1;
  for (const control of [...controls.slice(next), ...controls.slice(0, next)]) {
    control.focus();
    if (root.activeElement === control) return;
  }
}
