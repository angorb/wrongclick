import { isFilledString, isObject, isOneOf } from "./options";

/** An extra question in the form (U10). */
export interface ReportField {
  /** The name of the answer in the payload's `fields`. */
  id: string;
  label: string;
  type: "text" | "textarea" | "select" | "checkbox";
  /** A required checkbox must be checked. Default false. */
  required?: boolean;
  /** The choices of a select. */
  options?: { value: string; label: string }[];
}

/** By field id. A checkbox gives true or false, everything else a text. */
export type FieldAnswers = Record<string, string | boolean>;

export const FIELDS_HELP =
  'a list of { id, label, type, required }, where type is "text", "textarea", "select" or ' +
  '"checkbox", each id is used once, and a select also has options: [{ value, label }]';

const KNOWN_NAMES = ["id", "label", "type", "required", "options"];

export function isFieldList(value: unknown): value is ReportField[] {
  if (!Array.isArray(value) || !value.every(isField)) return false;
  return new Set(value.map((field) => field.id)).size === value.length;
}

function isField(field: unknown): field is ReportField {
  if (!isObject(field) || !Object.keys(field).every((name) => KNOWN_NAMES.includes(name))) {
    return false;
  }
  const { id, label, type, required, options } = field;
  return (
    isFilledString(id) &&
    isFilledString(label) &&
    isOneOf(type, ["text", "textarea", "select", "checkbox"]) &&
    isOneOf(required, [undefined, true, false]) &&
    (type === "select" ? isOptionList(options) : options === undefined)
  );
}

/** An empty value is what a select has when nothing is chosen, so it can't be an option. */
function isOptionList(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return false;
  return value.every(
    (option) => isObject(option) && isFilledString(option.value) && isFilledString(option.label),
  );
}
