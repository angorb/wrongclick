import { isElement, read, windowOf } from "../safe-dom";
import { hasPrivateMark, hasValueText } from "./privacy";

/** Elements whose content is never shown as text. */
const NOT_TEXT = [
  "script",
  "style",
  "noscript",
  "template",
  "head",
  "title",
  "iframe",
  "object",
  "canvas",
  "audio",
  "video",
];

/**
 * Collects the text the user can see in the element, including open shadow roots, with "\n"
 * between blocks. Private parts are always left out, and so are form values unless
 * `includeValues` is set to read an editable region. Stops after `limit` visible characters,
 * so selecting a large page stays fast.
 */
export function collectText(root: Element, limit: number, includeValues = false): string {
  const view = windowOf(root);
  let text = "";
  let count = 0;

  function visit(element: Element): void {
    const name = read(element, "localName");
    if (name === "br") text += "\n";
    if (NOT_TEXT.includes(name) || hasPrivateMark(element)) return;
    // Inside an editable region, its own text is fine but a select or textarea still isn't.
    const isRegionText = includeValues && name !== "select" && name !== "textarea";
    if (hasValueText(element) && !isRegionText) return;

    const { display, visibility } = view.getComputedStyle(element);
    if (display === "none") return;
    const isBlock = !display.startsWith("inline") && display !== "contents";
    if (isBlock) text += "\n";

    for (const node of displayedChildren(element)) {
      if (count >= limit) return;
      if (isElement(node)) {
        visit(node);
      } else if (read(node, "nodeType") === 3) {
        // Invisible text still takes up space between the words around it.
        const data = visibility === "visible" ? read(node as Text, "data") : " ";
        text += data;
        count += data.replace(/\s+/g, "").length;
      }
    }
    if (isBlock) text += "\n";
  }

  visit(root);
  return text;
}

/** Child nodes as displayed: a shadow root replaces the children, a slot shows its content. */
function displayedChildren(element: Element): Iterable<Node> {
  if (read(element, "localName") === "slot") {
    const assigned = read(element as HTMLSlotElement, "assignedNodes").call(element);
    if (assigned.length > 0) return assigned;
  }
  return read(read(element, "shadowRoot") ?? element, "childNodes");
}

/** Cuts text without leaving half of an emoji at the end. */
export function truncate(text: string, maxLength: number): string {
  return text.slice(0, maxLength).replace(/[\ud800-\udbff]$/, "");
}
