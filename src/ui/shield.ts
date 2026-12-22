import { documentOf } from "../safe-dom";
import { create } from "./dom";
import { createShadow } from "./shadow";

export interface Shield {
  frame: Element;
  close(): void;
}

/**
 * Covers the page with an invisible modal dialog while the picker is over a frame it can't
 * enter. Without it, the click would go to the frame and we would never hear about it. It has
 * to be modal to also work inside a modal dialog of the host.
 */
export function openShield(frame: Element): Shield {
  const doc = documentOf(frame);
  const { host, root } = createShadow(doc, "auto");
  const dialog = create(doc, "dialog", { class: "shield" });
  root.append(dialog);
  doc.documentElement.append(host);
  dialog.showModal();

  return {
    frame,
    close() {
      dialog.close();
      host.remove();
    },
  };
}
