/** Decides whether a right-click is ours. Only the default Alt trigger exists so far (T2). */
export function isTriggered(event: MouseEvent): boolean {
  return event.altKey;
}

/** Takes the event over completely: no native menu and no host menu (T7). */
export function claimEvent(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}
