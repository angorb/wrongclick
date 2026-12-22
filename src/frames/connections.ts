import type { TriggerOptions } from "../config";
import { guarded } from "../log";
import type { Rect } from "./geometry";
import { type FrameMessage, type OpenMessage, parseMessage, post } from "./messages";
import type { FrameTracker } from "./tracker";

export type OpenReply = (type: "opened" | "closed") => void;

export interface ConnectionsInput {
  allowedOrigins: string[];
  findFrame: FrameTracker["findFrame"];
  getTrigger: () => Required<TriggerOptions>;
  /** Whether right-clicks from a frame in this window can be answered right now. */
  canAnswer: (receiver: Window) => boolean;
  isPicking: () => boolean;
  /** Must reply "opened" at once, and "closed" when the menu or form is gone. */
  onOpen: (receiver: Window, frame: Element, message: OpenMessage, reply: OpenReply) => void;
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

/**
 * The parent's side of the connection with frames that called connectFrame() (F3 to F7). A
 * connected frame uses it too, for the frames inside it (F13).
 */
export function createConnections(input: ConnectionsInput): Connections {
  /** Each frame that said hello, its exact origin, and the window that contains it. */
  const frames = new Map<Window, { origin: string; receiver: Window }>();
  const ready = (): FrameMessage => ({ type: "ready", trigger: input.getTrigger() });

  function broadcast(message: FrameMessage): void {
    for (const [frame, { origin, receiver }] of frames) {
      if (frame.closed) frames.delete(frame);
      else if (message.type !== "ready" || input.canAnswer(receiver)) post(frame, origin, message);
    }
  }

  const onMessage = guarded((event: MessageEvent) => {
    if (!input.allowedOrigins.includes(event.origin)) return;
    const message = parseMessage(event.data);
    const receiver = event.currentTarget as Window;
    const frame = input.findFrame(receiver.document, event.source);
    if (!message || !frame) return;

    const source = event.source as Window;
    // Remembered even without an answer, for when we can answer later.
    if (message.type === "hello") frames.set(source, { origin: event.origin, receiver });
    // Without an answer, the frame keeps its native menu (F7).
    if (!input.canAnswer(receiver)) return;

    const reply = (answer: FrameMessage) => {
      if (!source.closed) post(source, event.origin, answer);
    };

    switch (message.type) {
      case "hello":
        reply(ready());
        if (input.isPicking()) reply({ type: "pick" });
        break;
      case "open":
        input.onOpen(receiver, frame, message, (type) => reply({ type }));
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
      const connection = view && frames.get(view);
      return Boolean(connection) && input.canAnswer((connection as { receiver: Window }).receiver);
    },
    setEnabled: (enabled) => broadcast(enabled ? ready() : { type: "bye" }),
    setPicking: (picking) => broadcast({ type: picking ? "pick" : "unpick" }),
  };
}
