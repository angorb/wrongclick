import { type FrameMessage, parseMessage, post } from "./frames/messages";
import { claimEvent, isTriggered } from "./trigger";

export interface ConnectFrameOptions {
  /** Exact origin of the page that called init(), such as "https://erp.example.internal". */
  parentOrigin: string;
}

export interface FrameConnection {
  destroy(): void;
}

/** How long the parent may take to confirm that it opened the menu (F7). */
const REPLY_TIMEOUT_MS = 1000;

/** Connects a cross-origin frame to the page that called init(). */
export function connectFrame({ parentOrigin }: ConnectFrameOptions): FrameConnection {
  const controller = new AbortController();
  const { signal } = controller;
  let connected = false;
  let replyTimer: number | undefined;

  function send(message: FrameMessage): void {
    post(window.parent, parentOrigin, message);
  }

  function onMessage(event: MessageEvent): void {
    if (event.source !== window.parent || event.origin !== parentOrigin) return;
    const message = parseMessage(event.data);
    if (message?.type === "ready") connected = true;
    if (message?.type === "bye") connected = false;
    if (message?.type === "opened") clearTimeout(replyTimer);
  }

  function onContextMenu(event: MouseEvent): void {
    // Without a parent there is nothing to replace the native menu, so leave it alone (F7).
    if (!connected || !isTriggered(event)) return;
    claimEvent(event);
    send({ type: "open", point: { x: event.clientX, y: event.clientY } });
    clearTimeout(replyTimer);
    replyTimer = window.setTimeout(() => {
      connected = false;
    }, REPLY_TIMEOUT_MS);
  }

  window.addEventListener("message", onMessage, { signal });
  window.addEventListener("contextmenu", onContextMenu, { capture: true, signal });
  // The parent may call init() after this frame loads, so ask again when the pointer arrives.
  document.addEventListener(
    "pointerover",
    () => {
      if (!connected) send({ type: "hello" });
    },
    { capture: true, signal },
  );
  send({ type: "hello" });

  return {
    destroy() {
      controller.abort();
      clearTimeout(replyTimer);
    },
  };
}
