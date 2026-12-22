/** For one option: a check, and what to say when it fails. */
export type Rule = [isValid: (value: unknown) => boolean, expected: string];

/**
 * Fills in defaults and throws when an option is wrong or unknown, naming the option and the
 * fix. `path` is the prefix for nested options, such as "capture.".
 */
export function resolveOptions<T extends object>(
  path: string,
  options: unknown,
  defaults: T,
  rules: { [K in keyof T]-?: Rule },
): T {
  if (typeof options !== "object" || options === null) {
    throw new Error(`[wrongclick] ${path.slice(0, -1)} must be an object.`);
  }
  const resolved = { ...defaults } as Record<string, unknown>;
  for (const [name, value] of Object.entries(options)) {
    if (value === undefined) continue;
    if (!Object.hasOwn(rules, name)) {
      const known = Object.keys(rules).join(", ");
      throw new Error(`[wrongclick] ${path}${name} is not an option. Use one of: ${known}.`);
    }
    const [isValid, expected] = rules[name as keyof T];
    if (!isValid(value)) throw new Error(`[wrongclick] ${path}${name} must be ${expected}.`);
    resolved[name] = value;
  }
  return resolved as T;
}

export function isOneOf(value: unknown, allowed: unknown[]): boolean {
  return allowed.includes(value);
}

export function isWholeNumber(value: unknown, minimum: number): boolean {
  return Number.isInteger(value) && Number(value) >= minimum;
}

export function isFilledString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** An origin such as "https://erp.example.internal": no path, no wildcard and not "null" (F4). */
export function isExactOrigin(value: unknown): boolean {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

export function isOriginList(value: unknown): boolean {
  return Array.isArray(value) && value.every(isExactOrigin);
}

export const ORIGINS_HELP =
  'a list of exact origins without a path, such as "https://widgets.example.internal"';

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isFunction(value: unknown): boolean {
  return typeof value === "function";
}
