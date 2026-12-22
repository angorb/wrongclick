import type { Rect } from "./frames/geometry";

/**
 * Reads a DOM property or method the way the browser defined it.
 *
 * In a form, <input name="id"> makes `form.id` return that input, and the same happens for
 * methods such as `getAttribute`. Named images and forms do this to `document` (L5). Looking
 * the property up on the prototypes skips those named elements. It also works for elements
 * from other frames, because each one is read through its own prototypes.
 */
export function read<T extends object, K extends keyof T>(target: T, key: K): T[K] {
  const property = findProperty(Object.getPrototypeOf(target), key);
  return property?.get ? property.get.call(target) : property?.value;
}

/** Remembers each lookup, because capturing on a large page reads tens of thousands. */
const knownProperties = new WeakMap<object, Map<PropertyKey, PropertyDescriptor | undefined>>();

function findProperty(prototype: object, key: PropertyKey): PropertyDescriptor | undefined {
  let known = knownProperties.get(prototype);
  if (!known) {
    known = new Map();
    knownProperties.set(prototype, known);
  }
  if (!known.has(key)) {
    let owner: object | null = prototype;
    while (owner && !Object.hasOwn(owner, key)) owner = Object.getPrototypeOf(owner);
    known.set(key, owner ? Object.getOwnPropertyDescriptor(owner, key) : undefined);
  }
  return known.get(key);
}

export function getAttribute(element: Element, name: string): string | null {
  return read(element, "getAttribute").call(element, name);
}

export function queryAll(root: Element | Document | ShadowRoot, selector: string): Element[] {
  return [...read(root as Element, "querySelectorAll").call(root, selector)];
}

export function documentOf(element: Element): Document {
  return read(element, "ownerDocument");
}

/** The window that shows the element. Null, whatever the type says, after it navigated away. */
export function windowOf(element: Element): Window {
  return read(documentOf(element), "defaultView") as Window;
}

/** The element's position in its own viewport, or null when its page no longer shows it. */
export function rectOf(element: Element): Rect | null {
  // Firefox keeps defaultView on a page that was navigated away, so compare the documents.
  if (!read(element, "isConnected") || windowOf(element)?.document !== documentOf(element)) {
    return null;
  }
  const { x, y, width, height } = read(element, "getBoundingClientRect").call(element);
  return { x, y, width, height };
}

export function isElement(node: Node): node is Element {
  return read(node, "nodeType") === 1;
}

/** The shadow root that directly contains the element, or null. */
export function shadowRootOf(element: Element): ShadowRoot | null {
  const root = read(element, "getRootNode").call(element);
  // Only a shadow root is a document fragment (type 11) with a host.
  return read(root, "nodeType") === 11 && "host" in root ? (root as ShadowRoot) : null;
}

/** The parent as displayed: through slots and out of shadow roots, within one document. */
export function displayParent(element: Element): Element | null {
  return (
    read(element, "assignedSlot") ??
    read(element, "parentElement") ??
    shadowRootOf(element)?.host ??
    null
  );
}
