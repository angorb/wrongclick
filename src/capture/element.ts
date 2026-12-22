import type { ElementDetails } from "../payload-types";
import { getAttribute, read } from "../safe-dom";
import { captureFormValues } from "./form-values";
import type { ResolvedCapture } from "./options";
import { editableRegionOf, isPrivate, isTextWithheld } from "./privacy";
import { selectorFor, shadowPath, shortSelector } from "./selector";
import { collectText, truncate } from "./text";

const MAX_TEXT_LENGTH = 200;

/** Attributes that hold what a user typed when they are inside an editable region (P1). */
const USER_CONTENT = ["href", "title", "alt"];

export function captureElement(element: Element, options: ResolvedCapture): ElementDetails {
  const selector = selectorFor(element, options);
  return {
    selector,
    shortSelector: shortSelector(element, options.testAttributes) ?? selector,
    shadowPath: shadowPath(element),
    tag: read(element, "localName"),
    text: options.captureText ? visibleText(element) : null,
    attributes: captureAttributes(element, options),
    rect: captureRect(element),
    formValues: captureFormValues(element, options),
  };
}

/** The visible text on one line, or null when the privacy rules withhold it. */
export function visibleText(element: Element): string | null {
  if (isTextWithheld(element)) return null;
  const text = collectText(element, MAX_TEXT_LENGTH).replace(/\s+/g, " ").trim();
  return truncate(text, MAX_TEXT_LENGTH).trim();
}

function captureAttributes(element: Element, options: ResolvedCapture): Record<string, string> {
  const region = editableRegionOf(element);
  const inPrivateArea = isPrivate(element);
  const isInsideRegion = region !== null && region !== element;

  const attributes: Record<string, string> = {};
  for (const name of [...options.attributes, ...options.testAttributes]) {
    if (inPrivateArea && name !== "id" && name !== "class") continue;
    if (isInsideRegion && USER_CONTENT.includes(name.toLowerCase())) continue;
    const value = getAttribute(element, name);
    if (value !== null) attributes[name] = value;
  }
  return attributes;
}

function captureRect(element: Element): ElementDetails["rect"] {
  const { x, y, width, height } = read(element, "getBoundingClientRect").call(element);
  return { x: round(x), y: round(y), width: round(width), height: round(height) };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
