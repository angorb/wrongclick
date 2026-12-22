import { isOneOf, isWholeNumber, type Rule, resolveOptions } from "../options";

export interface CaptureOptions {
  /** Set to false to never capture element text or labels. Default true. */
  captureText?: boolean;
  /** Attributes that may be captured. "value" is always left out. */
  attributes?: string[];
  /** Test attributes, in order of preference. Default ["data-testid"]. */
  testAttributes?: string[];
  /** Which form values to capture. Default "off". */
  formValues?: "off" | "marked" | "all" | ((control: Element) => boolean);
  /** "element" (default) or "form", which adds the rest of the owning form. */
  formValuesScope?: "element" | "form";
  /** Default 50. */
  maxFormControls?: number;
  /** Characters kept per form value. Default 500. */
  maxValueLength?: number;
  /** Replaces the algorithm behind `selector`. */
  getSelector?: (element: Element) => string;
}

export type ResolvedCapture = Required<Omit<CaptureOptions, "getSelector">> &
  Pick<CaptureOptions, "getSelector">;

const DEFAULTS: ResolvedCapture = {
  captureText: true,
  attributes: ["id", "class", "name", "type", "role", "title", "alt", "href", "aria-label"],
  testAttributes: ["data-testid"],
  formValues: "off",
  formValuesScope: "element",
  maxFormControls: 50,
  maxValueLength: 500,
  getSelector: undefined,
};

const isCount = (value: unknown) => isWholeNumber(value, 0);

const RULES: Record<keyof CaptureOptions, Rule> = {
  captureText: [(value) => typeof value === "boolean", "true or false"],
  attributes: [isNameList, "an array of attribute names"],
  testAttributes: [isNameList, "an array of attribute names"],
  formValues: [
    (value) => typeof value === "function" || isOneOf(value, ["off", "marked", "all"]),
    '"off", "marked", "all" or a function',
  ],
  formValuesScope: [(value) => isOneOf(value, ["element", "form"]), '"element" or "form"'],
  maxFormControls: [isCount, "a whole number, 0 or higher"],
  maxValueLength: [isCount, "a whole number, 0 or higher"],
  getSelector: [(value) => typeof value === "function", "a function"],
};

/** Checks the host's `capture` option and fills in the defaults. */
export function resolveCapture(options: CaptureOptions = {}): ResolvedCapture {
  const resolved = resolveOptions("capture.", options, DEFAULTS, RULES);
  // P2: "value" could hold what a user typed, so nothing after this point may see it.
  const withoutValue = (names: string[]) => names.filter((name) => name.toLowerCase() !== "value");
  return {
    ...resolved,
    attributes: withoutValue(resolved.attributes),
    testAttributes: withoutValue(resolved.testAttributes),
  };
}

function isNameList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every((name) => typeof name === "string" && /^[^\s"'<>/=]+$/.test(name))
  );
}
