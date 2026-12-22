import { warn } from "../log";

/**
 * Marks a document as handled by its own instance, so an instance in an outer page leaves its
 * right-clicks alone (F8). A registered symbol is shared between copies of this library, and
 * it is not a named global (L10).
 */
const OWNER = Symbol.for("wrongclick");

interface Owner {
  destroy: () => void;
}
type MarkedDocument = Document & { [OWNER]?: Owner };

/** Called by init(). A second instance on the same page replaces the first one. */
export function claimDocument(doc: Document, destroy: () => void): void {
  const previous = (doc as MarkedDocument)[OWNER];
  if (previous) {
    warn("init() was called again on this page. The new instance replaces the old one.");
    previous.destroy();
  }
  (doc as MarkedDocument)[OWNER] = { destroy };
}

/** Called by connectFrame(). Returns false when the page already has its own instance. */
export function claimForParent(doc: Document, destroy: () => void): boolean {
  if ((doc as MarkedDocument)[OWNER]) return false;
  (doc as MarkedDocument)[OWNER] = { destroy };
  return true;
}

export function releaseDocument(doc: Document): void {
  delete (doc as MarkedDocument)[OWNER];
}

/** Whether `view`, or a frame between it and `root`, belongs to another instance. */
export function isOwnedByInner(view: Window, root: Window): boolean {
  for (let current = view; current !== root; current = current.parent) {
    if ((current.document as MarkedDocument)[OWNER]) return true;
  }
  return false;
}

/** Whether `view` is `root` or a frame somewhere inside it. */
export function isInside(view: Window | null, root: Window): boolean {
  if (!view) return false;
  let current = view;
  while (current !== root && current !== current.parent) current = current.parent;
  return current === root;
}
