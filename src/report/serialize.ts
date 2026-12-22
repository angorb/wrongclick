/**
 * JSON.stringify for pages where an old library changed the built-in prototypes. Early
 * Prototype.js versions add Array.prototype.toJSON, which turns arrays into strings (L3).
 * JSON.stringify never looks up toJSON on plain strings, so it is safe for those.
 */
export function serialize(value: unknown): string {
  return write(value, []) ?? "null";
}

/** A deep copy holding only what JSON can hold. */
export function copyJson<T>(value: T): T {
  return JSON.parse(serialize(value));
}

/** Returns undefined for what JSON leaves out: functions, symbols and undefined itself. */
function write(value: unknown, parents: object[]): string | undefined {
  if (typeof value !== "object" || value === null) {
    // A BigInt is the only primitive with a toJSON lookup. Like JSON.stringify, refuse it.
    if (typeof value === "bigint") throw new TypeError("A BigInt can't be sent as JSON");
    return JSON.stringify(value);
  }
  if (parents.includes(value)) throw new TypeError("A circular value can't be sent as JSON");
  const path = [...parents, value];

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "null" : JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => write(item, path) ?? "null").join(",")}]`;
  }
  if ("toJSON" in value && typeof value.toJSON === "function") {
    return write(value.toJSON(), path);
  }

  const members: string[] = [];
  for (const key of Object.keys(value)) {
    const member = write((value as Record<string, unknown>)[key], path);
    if (member !== undefined) members.push(`${JSON.stringify(key)}:${member}`);
  }
  return `{${members.join(",")}}`;
}
