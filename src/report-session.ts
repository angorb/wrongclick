import type { CapturedPage } from "./capture/page";
import type { CapturedTarget } from "./capture/target";
import type { Config, ReportType } from "./config";
import type { Point, Rect } from "./frames/geometry";
import { buildPayload, createReportId } from "./report/payload";
import { sendReport } from "./report/send";
import { read } from "./safe-dom";
import { type FormAnswers, type ReportForm, showForm } from "./ui/form";
import { showHighlight } from "./ui/highlight";
import { showMenu } from "./ui/menu";
import { openSurface, type Surface } from "./ui/surface";

export interface SessionInput {
  /** The window that shows the UI, and where in it the user clicked. */
  view: Window;
  point: Point;
  /** Captured at the moment of the click (section 4). */
  capturedAt: Date;
  page: CapturedPage;
  target: CapturedTarget;
  /** Where the element is now, in the coordinates of `view`, or null when it isn't visible. */
  getRect: () => Rect | null;
  onClose: () => void;
}

export interface ReportSession {
  isOpen(): boolean;
  hasText(): boolean;
  /**
   * Brings the form back with its text when the page in `view` was replaced. That can only
   * happen in a frameset, where the form is inside one of the frames.
   */
  restoreIn(view: Window): void;
  close(): void;
}

/** One report, from the open menu until it is sent or closed. */
export function startSession(config: Config, input: SessionInput): ReportSession {
  // Stays the same across retries, so the server can discard duplicates.
  const reportId = createReportId();
  let isRestoring = false;
  let surface = openHighlightedSurface();
  let form: ReportForm | undefined;
  let chosenType: ReportType | undefined;

  showMenu(surface, config.types, (type) => openForm(type));

  function openHighlightedSurface(): Surface {
    const opened = openSurface(input.view.document, input.point);
    showHighlight(opened, input.getRect);
    opened.signal.addEventListener("abort", () => {
      if (!isRestoring) input.onClose();
    });
    return opened;
  }

  function openForm(type: ReportType, draft?: FormAnswers): void {
    const { signal } = surface;
    chosenType = type;
    form = showForm(surface, {
      type,
      element: input.target.element,
      maxMessageLength: config.maxMessageLength,
      draft,
      onSubmit: (answers) => send(type, answers, signal),
    });
  }

  function send(type: ReportType, answers: FormAnswers, signal: AbortSignal): Promise<void> {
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
    return sendReport(payload, config.endpoint, config.timeoutMs, signal);
  }

  return {
    isOpen: () => !surface.signal.aborted,
    hasText: () => form?.hasText() ?? false,
    restoreIn(view) {
      if (surface.signal.aborted || view !== input.view || surface.isInPage()) return;
      // In the middle of a rewrite. This runs again when the new page has loaded.
      if (!read(view.document, "documentElement")) return;

      const draft = form?.draft();
      isRestoring = Boolean(chosenType && draft);
      surface.close();
      if (!chosenType || !draft) return;
      isRestoring = false;
      surface = openHighlightedSurface();
      openForm(chosenType, draft);
    },
    close: () => surface.close(),
  };
}
