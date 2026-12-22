import type { FieldAnswers, ReportField } from "../report-fields";
import { create } from "./dom";
import { fill, type Labels } from "./labels";

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

export interface ExtraFields {
  /** Labels and controls, in order. */
  elements: HTMLElement[];
  answers(): FieldAnswers;
  hasText(): boolean;
  /** Marks the required fields without an answer, and returns the first one. */
  findMissing(): { label: string; control: Control } | undefined;
  setDisabled(disabled: boolean): void;
}

/** Creates the extra form fields the host configured (U10). */
export function createFields(
  doc: Document,
  labels: Labels,
  fields: ReportField[],
  draft: FieldAnswers | undefined,
): ExtraFields {
  const controls = fields.map((field, index) => {
    const control = createControl(doc, labels, field, `field-${index}`);
    const answer = draft?.[field.id];
    if (typeof answer === "boolean") (control as HTMLInputElement).checked = answer;
    else if (answer !== undefined) control.value = answer;
    return { field, control };
  });

  const answerOf = ({ field, control }: (typeof controls)[number]) =>
    field.type === "checkbox" ? (control as HTMLInputElement).checked : control.value;

  return {
    elements: controls.flatMap(({ field, control }) => describeField(doc, labels, field, control)),
    answers: () => Object.fromEntries(controls.map((item) => [item.field.id, answerOf(item)])),
    hasText: () =>
      controls.some(
        ({ field, control }) =>
          (field.type === "text" || field.type === "textarea") && control.value.trim() !== "",
      ),
    findMissing() {
      const missing = controls.filter((item) => {
        const answer = answerOf(item);
        const isEmpty = typeof answer === "string" ? answer.trim() === "" : !answer;
        const isMissing = item.field.required === true && isEmpty;
        if (isMissing) item.control.setAttribute("aria-invalid", "true");
        else item.control.removeAttribute("aria-invalid");
        return isMissing;
      });
      return missing[0] && { label: missing[0].field.label, control: missing[0].control };
    },
    setDisabled(disabled) {
      for (const { control } of controls) control.disabled = disabled;
    },
  };
}

function createControl(doc: Document, labels: Labels, field: ReportField, id: string): Control {
  const attributes: Record<string, string> = { id, part: "field", "aria-describedby": "error" };
  if (field.required) attributes.required = "";

  switch (field.type) {
    case "textarea":
      return create(doc, "textarea", { ...attributes, rows: "3" });
    case "select":
      return create(doc, "select", attributes, [
        create(doc, "option", { value: "" }, [labels.choose]),
        ...(field.options ?? []).map(({ value, label }) =>
          create(doc, "option", { value }, [label]),
        ),
      ]);
    default:
      return create(doc, "input", { ...attributes, type: field.type });
  }
}

function describeField(
  doc: Document,
  labels: Labels,
  { type, label, required }: ReportField,
  control: Control,
): HTMLElement[] {
  if (type === "checkbox") {
    return [create(doc, "label", { class: "checkbox" }, [control, ` ${label}`])];
  }
  const text = required ? label : fill(labels.optional, { field: label });
  return [create(doc, "label", { class: "field", for: control.id }, [text]), control];
}
