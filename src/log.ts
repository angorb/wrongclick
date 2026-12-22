/** Reports a problem in host code or configuration without ever throwing. */
export function warn(message: string, error?: unknown): void {
  console.warn(`[wrongclick] ${message}`, ...(error === undefined ? [] : [error]));
}
