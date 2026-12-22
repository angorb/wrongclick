import { guarded } from "../log";

type Child = Node | string;

/** Creates an element. Attributes are set as attributes, except `style`, which CSP blocks. */
export function create<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  attributes: Record<string, string> = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const element = doc.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

export function createButton(
  doc: Document,
  label: string,
  onClick: () => void,
  attributes: Record<string, string> = {},
): HTMLButtonElement {
  // type="button", because a sandboxed page may not be allowed to submit forms (F9).
  const button = create(doc, "button", { type: "button", part: "button", ...attributes }, [label]);
  button.addEventListener("click", guarded(onClick));
  return button;
}
