import type { ReportType } from "../config";
import type { ElementDetails, FormValue } from "../payload-types";
import { SendError } from "../report/send";
import type { FieldAnswers, ReportField } from "../report-fields";
import { create, createButton } from "./dom";
import { createFields } from "./fields";
import { fill, type Labels } from "./labels";
import type { Surface } from "./surface";

export interface FormAnswers {
  message: string;
  includeFormValues: boolean;
  fields: FieldAnswers;
}

export interface FormOptions {
  type: ReportType;
  fields: ReportField[];
  element: ElementDetails;
  maxMessageLength: number;
  /** What the user had already entered in a form that this one replaces. */
  draft?: FormAnswers | undefined;
  /** Sends one attempt. False when the host canceled it. Rejects when it failed. */
  onSubmit: (answers: FormAnswers) => Promise<boolean>;
}

export interface ReportForm {
  /** Whether closing would lose something the user wrote (U7). */
  hasText(): boolean;
  /** The current answers, or null once the report was sent. */
  draft(): FormAnswers | null;
}

const MAX_TARGET_TEXT = 60;
/** Long enough for a screen reader to read the confirmation. */
const CONFIRMATION_MS = 6000;
const PRIMARY = { class: "primary", part: "button primary-button" };

/** Replaces the menu in the panel with the form (U3). */
export function showForm(surface: Surface, options: FormOptions): ReportForm {
  const { doc, labels, announcer, panel, signal } = surface;
  const { type, element, maxMessageLength } = options;
  let isSending = false;
  let isSent = false;

  const message = create(doc, "textarea", {
    id: "message",
    part: "message",
    rows: "5",
    maxlength: String(maxMessageLength),
    required: "",
    "aria-describedby": "counter error",
  });
  const counter = create(doc, "p", { id: "counter", class: "counter" });
  const extraFields = createFields(doc, labels, options.fields, options.draft?.fields);
  const includeValues = create(doc, "input", { type: "checkbox", id: "include", checked: "" });
  const error = create(doc, "p", { id: "error", class: "error", part: "error" });
  const submit = createButton(doc, labels.submit, send, PRIMARY);
  const actions = create(doc, "div", { class: "actions" }, [
    submit,
    createButton(doc, labels.cancel, dismiss),
  ]);

  const keepWritingButton = createButton(doc, labels.keepWriting, keepWriting, PRIMARY);
  const confirmation = create(doc, "div", { class: "actions", hidden: "" }, [
    create(doc, "p", { id: "confirm" }, [labels.confirmDiscard]),
    keepWritingButton,
    createButton(doc, labels.discard, surface.close),
  ]);

  const fields = create(doc, "div", { class: "form", part: "form" }, [
    create(doc, "h2", { part: "heading" }, [type.label]),
    describeTarget(doc, labels, element),
    create(doc, "label", { for: "message" }, [labels.message]),
    message,
    counter,
    ...extraFields.elements,
    ...describeFormValues(doc, labels, element.formValues, includeValues),
    error,
    actions,
    confirmation,
  ]);
  const status = create(doc, "p", { class: "status", part: "status" });

  function answers(): FormAnswers {
    return {
      message: message.value,
      includeFormValues: includeValues.checked,
      fields: extraFields.answers(),
    };
  }

  function hasText(): boolean {
    return !isSent && (message.value.trim() !== "" || extraFields.hasText());
  }

  function dismiss(): void {
    if (!hasText()) {
      surface.close();
    } else if (!confirmation.hidden) {
      // Esc or a click outside while already asking means "no".
      keepWriting();
    } else {
      actions.hidden = true;
      confirmation.hidden = false;
      keepWritingButton.focus();
      announcer.announce(labels.confirmDiscard, "alert");
    }
  }

  function keepWriting(): void {
    announcer.clear();
    confirmation.hidden = true;
    actions.hidden = false;
    message.focus();
  }

  function setSending(value: boolean): void {
    isSending = value;
    submit.disabled = value;
    message.readOnly = value;
    includeValues.disabled = value;
    extraFields.setDisabled(value);
    status.textContent = value ? labels.sending : "";
  }

  function showError(text: string): void {
    error.textContent = text;
    announcer.announce(text, "alert");
  }

  async function send(): Promise<void> {
    if (isSending) return;
    message.removeAttribute("aria-invalid");
    const missing = extraFields.findMissing();
    if (message.value.trim() === "") {
      message.setAttribute("aria-invalid", "true");
      message.focus();
      showError(labels.messageMissing);
      return;
    }
    if (missing) {
      missing.control.focus();
      showError(fill(labels.fieldMissing, { field: missing.label }));
      return;
    }

    error.textContent = "";
    // A disabled button can't keep the focus, and Esc has to keep working.
    panel.focus();
    setSending(true);
    announcer.announce(labels.sending, "status");
    try {
      const wasSent = await options.onSubmit(answers());
      if (signal.aborted) return;
      if (wasSent) showSuccess();
      else showNotSent();
    } catch (failure) {
      if (!signal.aborted) showFailure(failure);
    }
  }

  function showSuccess(): void {
    isSent = true;
    setSending(false);
    status.textContent = labels.success;
    const close = createButton(doc, labels.close, surface.close, PRIMARY);
    fields.replaceChildren(create(doc, "div", { class: "actions" }, [close]));
    panel.prepend(status);
    close.focus();
    announcer.announce(labels.success, "status");
    const timer = setTimeout(surface.close, CONFIRMATION_MS);
    signal.addEventListener("abort", () => clearTimeout(timer));
  }

  function showNotSent(): void {
    setSending(false);
    status.textContent = labels.notSent;
    if (confirmation.hidden) submit.focus();
    announcer.announce(labels.notSent, "status");
  }

  function showFailure(failure: unknown): void {
    setSending(false);
    submit.textContent = labels.retry;
    if (confirmation.hidden) submit.focus();
    showError(failureText(labels, failure));
  }

  message.addEventListener("input", updateCounter);
  function updateCounter(): void {
    counter.textContent = fill(labels.counter, {
      count: message.value.length,
      max: maxMessageLength,
    });
  }

  if (options.draft) {
    message.value = options.draft.message;
    includeValues.checked = options.draft.includeFormValues;
  }
  updateCounter();
  surface.onDismiss = dismiss;
  surface.show(fields, status);
  message.focus();
  return { hasText, draft: () => (isSent ? null : answers()) };
}

function describeTarget(doc: Document, labels: Labels, element: ElementDetails): HTMLElement {
  const text = element.text ?? "";
  const shortText =
    text.length > MAX_TARGET_TEXT ? `${text.slice(0, MAX_TARGET_TEXT)}\u2026` : text;
  return create(doc, "p", { class: "target" }, [
    `${labels.target} `,
    create(doc, "code", {}, [element.tag]),
    shortText && ` \u201c${shortText}\u201d`,
  ]);
}

/** Shows what was captured and lets the user leave it out (V7). */
function describeFormValues(
  doc: Document,
  labels: Labels,
  formValues: FormValue[] | null,
  includeValues: HTMLInputElement,
): HTMLElement[] {
  if (!formValues?.length) return [];

  const list = create(doc, "dl");
  for (const control of formValues) {
    list.append(
      create(doc, "dt", {}, [control.label || control.name || control.type]),
      create(doc, "dd", {}, [describeValue(labels, control)]),
    );
  }
  return [
    create(doc, "label", { class: "checkbox" }, [includeValues, ` ${labels.includeFormValues}`]),
    create(doc, "details", {}, [
      create(doc, "summary", {}, [fill(labels.showFormValues, { count: formValues.length })]),
      list,
    ]),
  ];
}

function describeValue(labels: Labels, { value, checked, truncated }: FormValue): string {
  const text = (Array.isArray(value) ? value.join(", ") : value) + (truncated ? "\u2026" : "");
  if (checked === undefined) return text;
  return `${text} (${checked ? labels.checked : labels.notChecked})`;
}

function failureText(labels: Labels, failure: unknown): string {
  if (!(failure instanceof SendError)) return labels.errorOther;
  const texts = {
    network: labels.errorNetwork,
    timeout: labels.errorTimeout,
    redirect: labels.errorRedirect,
    status: labels.errorStatus,
  };
  return fill(texts[failure.reason], { status: failure.status ?? "" });
}
