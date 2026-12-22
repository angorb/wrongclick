import { afterEach } from "vitest";

afterEach(() => document.body.replaceChildren());

/** Puts the HTML in the page and returns the element with id="target". */
export function render(html: string): HTMLElement {
  document.body.innerHTML = html;
  return byId("target");
}

export function byId(id: string, root: Document | ShadowRoot = document): HTMLElement {
  const element = root.querySelector<HTMLElement>(`[id="${id}"]`);
  if (!element) throw new Error(`No element with id "${id}"`);
  return element;
}

export function addShadow(host: Element, html: string): ShadowRoot {
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = html;
  return root;
}

/** Adds a same-origin iframe containing the HTML. Without a doctype it is in quirks mode. */
export function addFrame(html: string, parent: Element = document.body): Document {
  const frame = parent.ownerDocument.createElement("iframe");
  parent.append(frame);
  const doc = frame.contentDocument as Document;
  doc.open();
  doc.write(html);
  doc.close();
  return doc;
}
