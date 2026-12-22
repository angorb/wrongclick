import type { Config } from "../config";
import type { WrongclickPayload } from "../payload-types";
import { serialize } from "./serialize";

export type FailureReason = "network" | "redirect" | "status" | "timeout";

/** Passed to `onError` when the endpoint could not be reached or did not accept the report. */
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

/** Posts the report. Resolves on any 2xx answer (N6) and rejects with a SendError. */
export async function postReport(
  payload: WrongclickPayload,
  { endpoint, headers, credentials }: Config,
  signal: AbortSignal,
): Promise<void> {
  const requestHeaders = new Headers(typeof headers === "function" ? await headers() : headers);
  requestHeaders.set("Content-Type", "application/json");
  signal.throwIfAborted();

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: requestHeaders,
      body: serialize(payload),
      credentials,
      // An expired session often redirects to a login page that answers 200 (N7).
      redirect: "manual",
      signal,
    });
  } catch (error) {
    throw new SendError("network", String(error));
  }

  if (response.type === "opaqueredirect") {
    throw new SendError("redirect", "The endpoint redirected the request");
  }
  if (!response.ok) {
    throw new SendError("status", `The endpoint answered ${response.status}`, response.status);
  }
}
