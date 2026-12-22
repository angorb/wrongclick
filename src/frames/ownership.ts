/**
 * Marks a document as handled by its own instance, so an instance in an outer page leaves its
 * right-clicks alone (F8). A registered symbol is shared between copies of this library, and
 * it is not a named global (L10).
 */
const OWNER = Symbol.for("wrongclick");

type MarkedDocument = Document & { [OWNER]?: true };

export function claimDocument(doc: Document): void {
  (doc as MarkedDocument)[OWNER] = true;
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
