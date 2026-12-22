import { warn } from "../log";
import { documentOf, getAttribute, isElement, queryAll, read, shadowRootOf } from "../safe-dom";
import type { ResolvedCapture } from "./options";
import { isPrivate } from "./privacy";

/**
 * Matches only an element without a parent element: <html>, or the top level of a shadow root.
 * It anchors a path that would otherwise also match deeper in the tree.
 */
const TOP_LEVEL = ":not(* > *)";

/**
 * The full path to the element from <html>, or from the top of its shadow root (S1, S5).
 *
 * Each step matches one element among its siblings, so only the start of the path can be
 * ambiguous. Checking just that keeps large pages fast: WebKit needs a quarter of a second to
 * run one such path on a table with 10,000 rows.
 */
export function buildSelector(element: Element): string {
  const path: Element[] = [];
  for (let el: Element | null = element; el; el = read(el, "parentElement")) path.unshift(el);

  const [top = "", ...rest] = path.map(stepFor);
  const selector = [top, ...rest].join(" > ");

  const shadowRoot = shadowRootOf(element);
  const matches = shadowRoot ? queryAll(shadowRoot, selector) : queryAll(documentOf(element), top);
  return matches.length > 1 ? [top + TOP_LEVEL, ...rest].join(" > ") : selector;
}

/** The host's own selector when `capture.getSelector` is set, otherwise the full path (S6). */
export function selectorFor(element: Element, { getSelector }: ResolvedCapture): string {
  if (getSelector) {
    try {
      const selector: unknown = getSelector(element);
      if (typeof selector === "string" && selector) return selector;
      warn("capture.getSelector did not return a selector. Using the built-in one.");
    } catch (error) {
      warn("capture.getSelector failed. Using the built-in selector.", error);
    }
  }
  return buildSelector(element);
}

/** A test attribute or id that is unique, or null when there is none (S2). */
export function shortSelector(element: Element, testAttributes: string[]): string | null {
  const candidates: string[] = [];
  if (!isPrivate(element)) {
    for (const name of testAttributes) {
      const value = getAttribute(element, name);
      if (value) candidates.push(`[${CSS.escape(name)}="${escapeString(value)}"]`);
    }
  }
  const id = getAttribute(element, "id");
  if (id) candidates.push(`#${CSS.escape(id)}`);

  return candidates.find((selector) => isUnique(selector, element)) ?? null;
}

/** One selector per shadow root around the element, outermost host first (S5). */
export function shadowPath(element: Element): string[] | null {
  const path: string[] = [];
  let root = shadowRootOf(element);
  while (root) {
    path.unshift(buildSelector(root.host));
    root = shadowRootOf(root.host);
  }
  return path.length > 0 ? path : null;
}

function isUnique(selector: string, element: Element): boolean {
  try {
    const matches = queryAll(shadowRootOf(element) ?? documentOf(element), selector);
    return matches.length === 1 && matches[0] === element;
  } catch {
    return false;
  }
}

/** Matches the element and none of its siblings. */
function stepFor(element: Element): string {
  const name = read(element, "localName");
  const step = CSS.escape(name);
  const siblings = siblingsOf(element);
  // HTML tag names match in any case.
  const sameName = siblings.filter(
    (el) => read(el, "localName").toLowerCase() === name.toLowerCase(),
  );

  // An uppercase HTML name, which only a script can create, never matches its own selector.
  const canUseName =
    read(element, "matches").call(element, step) &&
    // :nth-of-type() counts HTML and SVG elements with the same name separately.
    sameName.every((el) => isSameType(el, element));
  if (!canUseName) return `:nth-child(${siblings.indexOf(element) + 1})`;
  return sameName.length > 1 ? `${step}:nth-of-type(${sameName.indexOf(element) + 1})` : step;
}

function isSameType(a: Element, b: Element): boolean {
  return (
    read(a, "localName") === read(b, "localName") &&
    read(a, "namespaceURI") === read(b, "namespaceURI")
  );
}

/** All element children of the parent, including the element itself. */
function siblingsOf(element: Element): Element[] {
  const parent = read(element, "parentNode");
  return parent ? [...read(parent, "childNodes")].filter(isElement) : [element];
}

function escapeString(value: string): string {
  return value
    .replace(/["\\]/g, "\\$&")
    .replace(/\p{Cc}/gu, (character) => `\\${character.charCodeAt(0).toString(16)} `);
}
