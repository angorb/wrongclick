import { displayParent, documentOf, getAttribute, read, windowOf } from "../safe-dom";

/**
 * The privacy rules (V5, P1, P3). Everything that reads text, attributes or values from the
 * page asks this file first.
 */

const PRIVATE = "data-wrongclick-private";
const CAPTURE = "data-wrongclick-capture";

/** Elements whose text is a form value, or a list of possible ones. */
const VALUE_ELEMENTS = ["textarea", "select", "datalist", "option", "optgroup"];

const FORBIDDEN_TYPES = ["password", "hidden", "file"];
const FORBIDDEN_AUTOCOMPLETE = /^(current-password|new-password|one-time-code|cc-.*)$/;

export function hasPrivateMark(element: Element): boolean {
  return getAttribute(element, PRIVATE) !== null;
}

/**
 * Whether the element is on or inside a private area. Private areas reach through slots,
 * shadow roots and same-origin frames.
 */
export function isPrivate(element: Element): boolean {
  if (someAncestor(element, hasPrivateMark)) return true;
  const frame = windowOf(element)?.frameElement;
  return frame ? isPrivate(frame) : false;
}

/** Whether the element is on or inside an area marked for capture, in its own document. */
export function isMarkedForCapture(element: Element): boolean {
  return someAncestor(element, (el) => getAttribute(el, CAPTURE) !== null);
}

/** Whether a user can type into this element because of its own contenteditable attribute. */
export function isEditableHost(element: Element): boolean {
  const value = getAttribute(element, "contenteditable")?.toLowerCase();
  return value === "" || value === "true" || value === "plaintext-only";
}

/**
 * The outermost editable region around the element, or null. Read-only parts inside a region
 * count as part of it. With `designMode` on, the whole document is one region.
 */
export function editableRegionOf(element: Element): Element | null {
  const doc = documentOf(element);
  if (read(doc, "designMode") === "on") return read(doc, "body");

  let region: Element | null = null;
  for (let el: Element | null = element; el; el = displayParent(el)) {
    if (isEditableHost(el)) region = el;
  }
  return region;
}

/** Whether the text of this element, ignoring its ancestors, is a form value. */
export function hasValueText(element: Element): boolean {
  return VALUE_ELEMENTS.includes(read(element, "localName")) || isEditableHost(element);
}

/** Whether the element's text must stay out of the report (P1, P3). */
export function isTextWithheld(element: Element): boolean {
  return (
    isPrivate(element) ||
    editableRegionOf(element) !== null ||
    someAncestor(element, (el) => VALUE_ELEMENTS.includes(read(el, "localName")))
  );
}

/** Whether a control must never be captured, whatever the host configured (V5). */
export function isForbiddenControl(control: Element): boolean {
  if (FORBIDDEN_TYPES.includes(read(control as HTMLInputElement, "type"))) return true;
  const autocomplete = getAttribute(control, "autocomplete")?.toLowerCase() ?? "";
  if (autocomplete.split(/\s+/).some((token) => FORBIDDEN_AUTOCOMPLETE.test(token))) return true;
  return isPrivate(control);
}

function someAncestor(element: Element, matches: (element: Element) => boolean): boolean {
  for (let el: Element | null = element; el; el = displayParent(el)) {
    if (matches(el)) return true;
  }
  return false;
}
