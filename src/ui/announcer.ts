import { create } from "./dom";

/**
 * How long to wait after a focus change. VoiceOver drops a message that arrives together with
 * one, and only reads what got the focus.
 */
const DELAY_MS = 300;

export interface Announcer {
  /** Invisible elements that must stay where they are while the UI is open. */
  regions: HTMLElement[];
  /** Has a screen reader read the text. "alert" interrupts, "status" waits its turn. */
  announce(text: string, role: "alert" | "status"): void;
  /** Forgets the last message. */
  clear(): void;
}

export function createAnnouncer(doc: Document): Announcer {
  const alert = create(doc, "p", { class: "announcement", role: "alert" });
  const status = create(doc, "p", { class: "announcement", role: "status" });
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clear(): void {
    clearTimeout(timer);
    alert.textContent = "";
    status.textContent = "";
  }

  return {
    regions: [alert, status],
    announce(text, role) {
      clear();
      timer = setTimeout(() => {
        (role === "alert" ? alert : status).textContent = text;
      }, DELAY_MS);
    },
    clear,
  };
}
