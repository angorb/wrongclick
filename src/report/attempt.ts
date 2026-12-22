import type { Config, ContextOption } from "../config";
import { warn } from "../log";
import { isObject } from "../options";
import type { WrongclickPayload } from "../payload-types";
import { postReport, SendError } from "./send";
import { copyJson } from "./serialize";

/**
 * Sends the report once, including every host callback on the way. Resolves with what was
 * sent, or with null when `beforeSend` canceled it. Rejects when anything failed.
 */
export function attemptReport(
  payload: WrongclickPayload,
  config: Config,
  context: ContextOption,
  signal: AbortSignal,
): Promise<WrongclickPayload | null> {
  return withDeadline(config.timeoutMs, signal, async (attemptSignal) => {
    payload.context = await resolveContext(context);
    // The attempt may have timed out while a callback was busy. Don't send anything then.
    attemptSignal.throwIfAborted();

    const final = config.beforeSend ? await config.beforeSend(payload) : payload;
    attemptSignal.throwIfAborted();
    if (final === false) return null;
    if (!isObject(final) || typeof final.reportId !== "string") {
      throw new TypeError("beforeSend must return the payload, or false to not send it");
    }

    if (config.transport) await config.transport(final, { signal: attemptSignal });
    else await postReport(final, config, attemptSignal);
    return final;
  });
}

/** A report without context is better than no report (N4). */
async function resolveContext(context: ContextOption): Promise<Record<string, unknown>> {
  try {
    const value = typeof context === "function" ? await context() : context;
    if (!isObject(value)) throw new TypeError("context must be an object");
    return copyJson(value);
  } catch (error) {
    warn("context failed. The report is sent without it.", error);
    return {};
  }
}

/** Runs `task` until it settles, the time is up, or `signal` aborts (N8). */
async function withDeadline<T>(
  timeoutMs: number,
  signal: AbortSignal,
  task: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;

  const interrupted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort);
    timer = setTimeout(
      () => reject(new SendError("timeout", `No answer within ${timeoutMs} ms`)),
      timeoutMs,
    );
  });

  try {
    return await Promise.race([task(controller.signal), interrupted]);
  } finally {
    clearTimeout(timer);
    if (onAbort) signal.removeEventListener("abort", onAbort);
    // Stops a request that is still running after a timeout. Does nothing after a success.
    controller.abort();
  }
}
