import type { CapturedPage } from "../capture/page";
import type { CapturedTarget } from "../capture/target";
import type { WrongclickPayload } from "../payload-types";
import { copyJson } from "./serialize";

export interface ReportInput {
  reportId: string;
  type: string;
  message: string;
  fields: WrongclickPayload["fields"];
  capturedAt: Date;
  submittedAt: Date;
  page: CapturedPage;
  target: CapturedTarget;
  /** False when the user chose to leave the form values out (V7). */
  includeFormValues: boolean;
  context: Record<string, unknown>;
}

/** Builds a payload that shares nothing with its input, so the host may change it freely. */
export function buildPayload(input: ReportInput): WrongclickPayload {
  const { element, frame } = input.target;
  return copyJson({
    schemaVersion: 1,
    reportId: input.reportId,
    type: input.type,
    message: input.message,
    fields: input.fields,
    capturedAt: input.capturedAt.toISOString(),
    submittedAt: input.submittedAt.toISOString(),
    page: input.page.page,
    frame,
    element: { ...element, formValues: input.includeFormValues ? element.formValues : null },
    client: input.page.client,
    context: input.context,
  });
}

/** A version 4 UUID. crypto.randomUUID() doesn't exist on plain HTTP pages (L4). */
export function createReportId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;

  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
