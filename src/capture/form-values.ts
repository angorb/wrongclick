import { warn } from "../log";
import type { FormValue } from "../payload-types";
import { displayParent, documentOf, getAttribute, queryAll, read, shadowRootOf } from "../safe-dom";
import { visibleText } from "./element";
import type { ResolvedCapture } from "./options";
import {
  editableRegionOf,
  hasPrivateMark,
  isEditableHost,
  isForbiddenControl,
  isMarkedForCapture,
} from "./privacy";
import { selectorFor } from "./selector";
import { collectText, truncate } from "./text";

const CONTROLS = "input, textarea, select, [contenteditable]";
const BUTTON_TYPES = ["submit", "button", "reset", "image"];

/** The form values the host allows, or null when capture is off (V1 to V6). */
export function captureFormValues(element: Element, options: ResolvedCapture): FormValue[] | null {
  if (options.formValues === "off") return null;

  const formValues: FormValue[] = [];
  for (const control of findControls(element, options.formValuesScope)) {
    if (formValues.length >= options.maxFormControls) break;
    if (isForbiddenControl(control) || !isAllowed(control, options.formValues)) continue;
    const value = readValue(control, options.maxValueLength);
    if (value) formValues.push(describeControl(control, value, options));
  }
  return formValues;
}

function isAllowed(control: Element, rule: ResolvedCapture["formValues"]): boolean {
  if (typeof rule !== "function") return rule === "all" || isMarkedForCapture(control);
  try {
    return Boolean(rule(control));
  } catch (error) {
    warn("capture.formValues failed for a control, so its value is left out.", error);
    return false;
  }
}

/** All controls in scope, in document order and without duplicates (V3). */
function findControls(element: Element, scope: "element" | "form"): Element[] {
  const own = controlFor(element);
  const form = scope === "form" ? owningForm(element) : null;
  // A form can own controls outside it, through their form attribute.
  const searchRoot = form ? (shadowRootOf(element) ?? documentOf(element)) : element;

  const controls = new Set<Element>();
  for (const candidate of queryAll(searchRoot, CONTROLS)) {
    const control = controlFor(candidate);
    const isInScope =
      control &&
      (control === own || contains(element, control) || (form && owningForm(control) === form));
    if (isInScope) controls.add(control);
  }
  return own && !controls.has(own) ? [own, ...controls] : [...controls];
}

/**
 * The control an element stands for: itself, the select around an option, or the editable
 * region around its content.
 */
function controlFor(element: Element): Element | null {
  const name = read(element, "localName");
  if (name === "textarea" || name === "select") return element;
  if (name === "input") {
    return BUTTON_TYPES.includes(read(element as HTMLInputElement, "type")) ? null : element;
  }
  if (name === "option" || name === "optgroup") return closest(element, "select");
  return editableRegionOf(element);
}

function owningForm(element: Element): HTMLFormElement | null {
  const form = read(element as HTMLInputElement, "form");
  return form ?? (closest(element, "form") as HTMLFormElement | null);
}

function closest(element: Element, selector: string): Element | null {
  return read(element, "closest").call(element, selector);
}

function contains(element: Element, other: Element): boolean {
  return read(element, "contains").call(element, other);
}

type Value = Pick<FormValue, "value" | "checked" | "truncated">;

/** The control's current state, or null when it is private after all. */
function readValue(control: Element, maxLength: number): Value | null {
  const name = read(control, "localName");

  if (name === "select") {
    const selected = [...read(control as HTMLSelectElement, "selectedOptions")];
    // A mark on the chosen option or its group makes the choice itself private.
    if (selected.some((option) => hasPrivateMark(option) || isInPrivateGroup(option))) return null;
    const values = selected.map((option) => read(option, "value"));
    const cut = values.map((value) => truncate(value, maxLength));
    return {
      value: read(control as HTMLSelectElement, "multiple") ? cut : (cut[0] ?? ""),
      truncated: values.some((value) => value.length > maxLength),
    };
  }

  const isField = name === "input" || name === "textarea";
  const value = isField
    ? read(control as HTMLInputElement, "value")
    : regionText(control, maxLength);
  const result: Value = {
    value: truncate(value, maxLength),
    truncated: value.length > maxLength,
  };
  const type = read(control as HTMLInputElement, "type");
  if (type === "checkbox" || type === "radio") {
    result.checked = read(control as HTMLInputElement, "checked");
  }
  return result;
}

function isInPrivateGroup(option: Element): boolean {
  const parent = displayParent(option);
  return parent !== null && hasPrivateMark(parent);
}

/** Text of an editable region with its line breaks. Reads one extra character to detect a cut. */
function regionText(region: Element, maxLength: number): string {
  return collectText(region, maxLength + 1, true)
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n\s*/g, "\n")
    .trim();
}

function describeControl(control: Element, value: Value, options: ResolvedCapture): FormValue {
  return {
    selector: selectorFor(control, options),
    name: getAttribute(control, "name") ?? "",
    label: options.captureText ? labelOf(control) : null,
    type: isEditableHost(control) || isBody(control) ? "contenteditable" : typeOf(control),
    ...value,
  };
}

function typeOf(control: Element): string {
  return read(control as HTMLInputElement, "type");
}

function isBody(control: Element): boolean {
  return read(control, "localName") === "body";
}

/** The control's label. Goes through the same privacy rules as any other text. */
function labelOf(control: Element): string | null {
  const label = read(control as HTMLInputElement, "labels")?.[0];
  if (label) return visibleText(label) || null;

  const root = shadowRootOf(control) ?? documentOf(control);
  for (const id of getAttribute(control, "aria-labelledby")?.split(/\s+/) ?? []) {
    const element = id ? queryAll(root, `#${CSS.escape(id)}`)[0] : undefined;
    if (element) return visibleText(element) || null;
  }
  return getAttribute(control, "aria-label");
}
