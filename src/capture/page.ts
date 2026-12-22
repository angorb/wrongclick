import type { ClientDetails, PageDetails } from "../payload-types";
import { read } from "../safe-dom";

export interface CapturedPage {
  page: PageDetails;
  client: ClientDetails;
}

/** Describes the page that called init() and the user's browser. */
export function capturePage(view: Window): CapturedPage {
  return {
    page: {
      url: view.location.href,
      title: read(view.document, "title"),
      referrer: read(view.document, "referrer"),
    },
    client: {
      userAgent: view.navigator.userAgent,
      language: view.navigator.language,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      viewport: { width: view.innerWidth, height: view.innerHeight },
      scroll: { x: view.scrollX, y: view.scrollY },
      devicePixelRatio: view.devicePixelRatio,
    },
  };
}
