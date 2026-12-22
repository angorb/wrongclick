import type { CapturedPage } from "./capture/page";
import type { CapturedTarget } from "./capture/target";
import type { Config } from "./config";
import type { Point, Rect } from "./frames/geometry";
import { buildPayload, createReportId } from "./report/payload";
import { sendReport } from "./report/send";
import { type ReportForm, showForm } from "./ui/form";
import { showHighlight } from "./ui/highlight";
import { showMenu } from "./ui/menu";
import { openSurface } from "./ui/surface";

export interface SessionInput {
  /** The document that shows the UI, and where in it the user clicked. */
  doc: Document;
  point: Point;
  /** Captured at the moment of the click (section 4). */
  capturedAt: Date;
  page: CapturedPage;
  target: CapturedTarget;
  /** Where the element is now, in the coordinates of `doc`, or null when it is gone. */
  getRect: () => Rect | null;
}

export interface ReportSession {
  isOpen(): boolean;
  hasText(): boolean;
  close(): void;
}

/** One report, from the open menu until it is sent or closed. */
export function startSession(config: Config, input: SessionInput): ReportSession {
  // Stays the same across retries, so the server can discard duplicates.
  const reportId = createReportId();
  const surface = openSurface(input.doc, input.point);
  let form: ReportForm | undefined;

  showHighlight(surface, input.getRect);
  showMenu(surface, config.types, (type) => {
    form = showForm(surface, {
      type,
      element: input.target.element,
      maxMessageLength: config.maxMessageLength,
      onSubmit: (answers) => {
        const payload = buildPayload({
          ...answers,
          reportId,
          type: type.id,
          fields: {},
          capturedAt: input.capturedAt,
          submittedAt: new Date(),
          page: input.page,
          target: input.target,
          context: {},
        });
        return sendReport(payload, config.endpoint, config.timeoutMs, surface.signal);
      },
    });
  });

  return {
    isOpen: () => !surface.signal.aborted,
    hasText: () => form?.hasText() ?? false,
    close: surface.close,
  };
}
