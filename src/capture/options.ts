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

/** For each option: a check, and what to say when it fails. */
const RULES: Record<keyof CaptureOptions, [(value: unknown) => boolean, string]> = {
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
  const resolved: Record<string, unknown> = { ...DEFAULTS };

  for (const [name, value] of Object.entries(options)) {
    if (value === undefined) continue;
    const rule = Object.hasOwn(RULES, name) ? RULES[name as keyof CaptureOptions] : undefined;
    if (!rule) {
      const known = Object.keys(RULES).join(", ");
      throw new Error(`[wrongclick] capture.${name} is not an option. Use one of: ${known}.`);
    }
    const [isValid, expected] = rule;
    if (!isValid(value)) throw new Error(`[wrongclick] capture.${name} must be ${expected}.`);
    // P2: "value" could hold what a user typed, so nothing after this point may see it.
    resolved[name] = Array.isArray(value)
      ? value.filter((attribute) => attribute.toLowerCase() !== "value")
      : value;
  }
  return resolved as unknown as ResolvedCapture;
}

function isOneOf(value: unknown, allowed: string[]): boolean {
  return allowed.includes(value as string);
}

function isCount(value: unknown): boolean {
  return Number.isInteger(value) && Number(value) >= 0;
}

function isNameList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every((name) => typeof name === "string" && /^[^\s"'<>/=]+$/.test(name))
  );
}
