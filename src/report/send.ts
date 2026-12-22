import type { WrongclickPayload } from "../payload-types";
import { serialize } from "./serialize";

export type FailureReason = "network" | "redirect" | "status" | "timeout";

export class SendError extends Error {
  constructor(
    readonly reason: FailureReason,
    message: string,
    /** The HTTP status, when the server answered with an error. */
    readonly status?: number,
  ) {
    super(message);
    this.name = "SendError";
  }
}

/** Sends the report once. Resolves on any 2xx answer (N6) and rejects with a SendError. */
export async function sendReport(
  payload: WrongclickPayload,
  endpoint: string,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<void> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: serialize(payload),
      credentials: "same-origin",
      // An expired session often redirects to a login page that answers 200 (N7).
      redirect: "manual",
      signal: controller.signal,
    });
  } catch (error) {
    if (timedOut) throw new SendError("timeout", `No answer within ${timeoutMs} ms`);
    throw new SendError("network", String(error));
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }

  if (response.type === "opaqueredirect") {
    throw new SendError("redirect", "The endpoint redirected the request");
  }
  if (!response.ok) {
    throw new SendError("status", `The endpoint answered ${response.status}`, response.status);
  }
}
