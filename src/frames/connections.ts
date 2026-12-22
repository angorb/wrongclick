import type { TriggerOptions } from "../config";
import { guarded } from "../log";
import type { Rect } from "./geometry";
import { type FrameMessage, type OpenMessage, parseMessage, post } from "./messages";
import type { FrameTracker } from "./tracker";

export interface ConnectionsInput {
  allowedOrigins: string[];
  findFrame: FrameTracker["findFrame"];
  trigger: Required<TriggerOptions>;
  /** Whether right-clicks from a frame in this window can be answered right now. */
  canAnswer: (receiver: Window) => boolean;
  isPicking: () => boolean;
  /** `onClose` must run when the menu or form for this message is gone. */
  onOpen: (receiver: Window, frame: Element, message: OpenMessage, onClose: () => void) => void;
  onHover: (receiver: Window, frame: Element, rect: Rect | null) => void;
  onCancelPicking: () => void;
}

export interface Connections {
  /** Listens for messages in a window. Must be the same function every time. */
  onMessage: (event: MessageEvent) => void;
  isConnected(frame: Element): boolean;
  /** Tells all connected frames that the parent handles right-clicks, or stopped doing so. */
  setEnabled(enabled: boolean): void;
  setPicking(picking: boolean): void;
}

/** The parent's side of the connection with frames that called connectFrame() (F3 to F7). */
export function createConnections(input: ConnectionsInput): Connections {
  /** Each frame and the exact origin it connected from. */
  const frames = new Map<Window, string>();
  const ready: FrameMessage = { type: "ready", trigger: input.trigger };

  function broadcast(message: FrameMessage): void {
    for (const [frame, origin] of frames) {
      if (frame.closed) frames.delete(frame);
      else post(frame, origin, message);
    }
  }

  const onMessage = guarded((event: MessageEvent) => {
    if (!input.allowedOrigins.includes(event.origin)) return;
    const message = parseMessage(event.data);
    const receiver = event.currentTarget as Window;
    const frame = input.findFrame(receiver.document, event.source);
    // Without an answer, the frame keeps its native menu (F7).
    if (!message || !frame || !input.canAnswer(receiver)) return;

    const source = event.source as Window;
    const reply = (answer: FrameMessage) => {
      if (!source.closed) post(source, event.origin, answer);
    };

    switch (message.type) {
      case "hello":
        frames.set(source, event.origin);
        reply(ready);
        if (input.isPicking()) reply({ type: "pick" });
        break;
      case "open":
        input.onOpen(receiver, frame, message, () => reply({ type: "closed" }));
        reply({ type: "opened" });
        break;
      case "hover":
        if (input.isPicking()) input.onHover(receiver, frame, message.rect);
        break;
      case "cancel":
        input.onCancelPicking();
        break;
    }
  });

  return {
    onMessage,
    isConnected: (frame) => {
      const view = (frame as HTMLIFrameElement).contentWindow;
      return view !== null && frames.has(view);
    },
    setEnabled: (enabled) => broadcast(enabled ? ready : { type: "bye" }),
    setPicking: (picking) => broadcast({ type: picking ? "pick" : "unpick" }),
  };
}
