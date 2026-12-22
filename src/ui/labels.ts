/** Every text in the UI, in English. {name} marks a value that is filled in (U9). */
export const defaultLabels = {
  dialog: "Feedback",
  menu: "What would you like to send?",
  target: "About",
  message: "Message",
  counter: "{count} / {max}",
  includeFormValues: "Include form values",
  showFormValues: "Show form values ({count})",
  checked: "checked",
  notChecked: "not checked",
  submit: "Submit",
  retry: "Try again",
  cancel: "Cancel",
  close: "Close",
  sending: "Sending\u2026",
  success: "Thank you. Your report was sent.",
  optional: "{field} (optional)",
  choose: "Choose\u2026",
  fieldMissing: "Answer this first: {field}",
  messageMissing: "Write a message first.",
  confirmDiscard: "Discard what you wrote?",
  discard: "Discard",
  keepWriting: "Keep writing",
  notSent: "Your report was not sent.",
  errorOther: "The report couldn't be sent. Try again.",
  errorNetwork: "Couldn't reach the server. Check your connection and try again.",
  errorTimeout: "The server took too long to answer. Try again.",
  errorRedirect:
    "The report wasn't accepted. You may be signed out: sign in in another tab, then try again.",
  errorStatus: "The server didn't accept the report (error {status}). Try again.",
};

export type Labels = Record<keyof typeof defaultLabels, string>;

export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, name) => String(values[name] ?? match));
}
