/** Reports a problem in host code or configuration without ever throwing. */
export function warn(message: string, error?: unknown): void {
  console.warn(`[wrongclick] ${message}`, ...(error === undefined ? [] : [error]));
}

/** Wraps an event handler, so an error in it never reaches the host page. */
export function guarded<Args extends unknown[]>(
  handler: (...args: Args) => void,
): (...args: Args) => void {
  return (...args) => {
    try {
      handler(...args);
    } catch (error) {
      warn("Something went wrong. The page itself is not affected.", error);
    }
  };
}

/** Runs a host callback, which may be async, and only logs what goes wrong in it. */
export async function callHost(name: string, callback: () => unknown): Promise<void> {
  try {
    await callback();
  } catch (error) {
    warn(`${name} failed.`, error);
  }
}
