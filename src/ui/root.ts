import type { Point } from "../frames/geometry";
import { styles } from "./styles";

export interface OpenMenu {
  close(): void;
}

const TYPES = ["Bug report", "Suggestion", "Feature request", "Note"];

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

/**
 * Opens the menu in `doc` at `point`, and a message box once a type is chosen.
 *
 * Everything sits in one modal <dialog>. That puts it above any modal the host has open and
 * makes the rest of the page inert, so a host focus trap can't take the focus back (I3).
 */
export function openMenu(doc: Document, point: Point): OpenMenu {
  const view = doc.defaultView as Window & typeof globalThis;
  const controller = new AbortController();
  const { signal } = controller;

  const host = doc.createElement("wrongclick-ui");
  const shadow = host.attachShadow({ mode: "open" });
  // A constructed stylesheet only works in the document whose window created it.
  const sheet = new view.CSSStyleSheet();
  sheet.replaceSync(styles);
  shadow.adoptedStyleSheets = [sheet];

  const dialog = doc.createElement("dialog");
  dialog.setAttribute("aria-label", "Feedback");
  const panel = doc.createElement("div");
  panel.className = "panel";
  dialog.append(panel);
  shadow.append(dialog);

  function close(): void {
    controller.abort();
    dialog.close();
    host.remove();
  }

  function showMessageBox(type: string): void {
    const message = doc.createElement("textarea");
    message.setAttribute("aria-label", type);
    panel.removeAttribute("role");
    panel.replaceChildren(message);
    placePanel();
    message.focus();
  }

  function placePanel(): void {
    const maxX = dialog.clientWidth - panel.offsetWidth;
    const maxY = dialog.clientHeight - panel.offsetHeight;
    panel.style.left = `${Math.max(0, Math.min(point.x, maxX))}px`;
    panel.style.top = `${Math.max(0, Math.min(point.y, maxY))}px`;
  }

  panel.setAttribute("role", "menu");
  for (const type of TYPES) {
    const item = doc.createElement("button");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.textContent = type;
    item.addEventListener("click", () => showMessageBox(type));
    panel.append(item);
  }

  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    // Handling the key ourselves stops Chrome from closing the dialog on its own.
    event.preventDefault();
    close();
  });
  for (const type of PRIVATE_EVENTS) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }
  shieldFromFocusTraps(view, host, signal);

  doc.documentElement.append(host);
  dialog.showModal();
  placePanel();
  (panel.firstElementChild as HTMLElement).focus();

  return { close };
}

/**
 * Focus traps listen on the document for focus changes and Tab. The inert page already stops
 * them from moving the focus, but they could still cancel Tab. Listening on the window in the
 * capture phase lets us stop these events before a trap sees them.
 */
function shieldFromFocusTraps(view: Window, host: Element, signal: AbortSignal): void {
  const shield = (event: Event) => {
    if (event.type === "keydown" && (event as KeyboardEvent).key !== "Tab") return;
    if (event.composedPath().includes(host)) event.stopImmediatePropagation();
  };
  for (const type of ["focus", "focusin", "blur", "focusout", "keydown"]) {
    view.addEventListener(type, shield, { capture: true, signal });
  }
}
