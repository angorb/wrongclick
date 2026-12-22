import type { CapturedPage } from "./capture/page";
import type { CapturedTarget } from "./capture/target";
import type { Config, ContextOption, ReportType } from "./config";
import type { Point, Rect } from "./frames/geometry";
import { callHost } from "./log";
import { attemptReport } from "./report/attempt";
import { buildPayload, createReportId } from "./report/payload";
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
  /** Read on every attempt, because the host can change it with setContext(). */
  getContext: () => ContextOption;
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
    const opened = openSurface(input.view.document, input.point, config);
    showHighlight(opened.dialog, input.getRect, opened.signal);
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
      fields: [...config.fields, ...(type.fields ?? [])],
      element: input.target.element,
      maxMessageLength: config.maxMessageLength,
      draft,
      onSubmit: (answers) => send(type, answers, signal),
    });
  }

  /** Resolves with false when the host's beforeSend canceled the report. */
  async function send(
    type: ReportType,
    answers: FormAnswers,
    signal: AbortSignal,
  ): Promise<boolean> {
    // Built again for every attempt, so changes by beforeSend don't add up.
    const payload = buildPayload({
      ...answers,
      reportId,
      type: type.id,
      capturedAt: input.capturedAt,
      submittedAt: new Date(),
      page: input.page,
      target: input.target,
      context: {},
    });
    try {
      const sent = await attemptReport(payload, config, input.getContext(), signal);
      if (sent) callHost("onSuccess", () => config.onSuccess?.(sent));
      return sent !== null;
    } catch (error) {
      // The user closed the form, which is not a failure.
      if (!signal.aborted) callHost("onError", () => config.onError?.(error, payload));
      throw error;
    }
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
