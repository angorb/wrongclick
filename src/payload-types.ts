/** The JSON that is sent to the endpoint. See section 5 of REQUIREMENTS.md. */
export interface WrongclickPayload {
  schemaVersion: 1;
  /** Stays the same when the user retries, so the server can discard duplicates. */
  reportId: string;
  type: string;
  message: string;
  /** Answers to extra form fields. */
  fields: Record<string, string | boolean>;
  /** When the user right-clicked. */
  capturedAt: string;
  submittedAt: string;
  page: PageDetails;
  frame: FrameDetails | null;
  element: ElementDetails;
  client: ClientDetails;
  /** The host's own data. */
  context: Record<string, unknown>;
}

/** The page that called init(). */
export interface PageDetails {
  url: string;
  title: string;
  referrer: string;
}

export interface FrameDetails {
  /** Each iframe from the outermost in. `url` is the page it contains. */
  path: { selector: string; shadowPath: string[] | null; url: string }[];
  url: string;
  /** Null when the frame is in a private area. */
  title: string | null;
  crossOrigin: boolean;
}

export interface ElementDetails {
  selector: string;
  shortSelector: string;
  shadowPath: string[] | null;
  tag: string;
  /** Null when text capture is off or the text is private or a form value. */
  text: string | null;
  attributes: Record<string, string>;
  /** CSS pixels, relative to the viewport of the document containing the element. */
  rect: { x: number; y: number; width: number; height: number };
  /** Null when capture is off or the user left the values out. */
  formValues: FormValue[] | null;
}

export interface FormValue {
  selector: string;
  name: string;
  label: string | null;
  /** As the browser reports it, such as "text" or "select-one", or "contenteditable". */
  type: string;
  /** An array for a multiple select. */
  value: string | string[];
  /** Only for checkboxes and radio buttons. */
  checked?: boolean;
  truncated: boolean;
}

export interface ClientDetails {
  userAgent: string;
  language: string;
  timeZone: string;
  viewport: { width: number; height: number };
  scroll: { x: number; y: number };
  devicePixelRatio: number;
}
