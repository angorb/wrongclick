import { type CaptureOptions, type ResolvedCapture, resolveCapture } from "./capture/options";
import { isExactOrigin, isFilledString, isWholeNumber, type Rule, resolveOptions } from "./options";

export interface ReportType {
  id: string;
  label: string;
}

export interface FrameOptions {
  /** Set to false to ignore right-clicks in same-origin frames. Default true. */
  sameOrigin?: boolean;
  /** Exact origins of cross-origin frames that may call connectFrame(). */
  allowedOrigins?: string[];
}

export interface InitOptions {
  /** Where reports are sent. Absolute, or relative to the page. */
  endpoint: string;
  /** How long one attempt may take. Default 15000. */
  timeoutMs?: number;
  /** The report types in the menu. Default: bug, suggestion, feature and note. */
  types?: ReportType[];
  /** Default 5000 characters. */
  maxMessageLength?: number;
  capture?: CaptureOptions;
  frames?: FrameOptions;
}

export interface Config {
  endpoint: string;
  timeoutMs: number;
  types: ReportType[];
  maxMessageLength: number;
  capture: ResolvedCapture;
  frames: Required<FrameOptions>;
}

const DEFAULTS: Required<InitOptions> = {
  endpoint: "",
  timeoutMs: 15_000,
  types: [
    { id: "bug", label: "Bug report" },
    { id: "suggestion", label: "Suggestion" },
    { id: "feature", label: "Feature request" },
    { id: "note", label: "Note" },
  ],
  maxMessageLength: 5000,
  capture: {},
  frames: {},
};

const FRAME_DEFAULTS: Required<FrameOptions> = { sameOrigin: true, allowedOrigins: [] };

const ENDPOINT_HELP = 'the address that receives reports, such as "/api/feedback"';
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const RULES: Record<keyof InitOptions, Rule> = {
  endpoint: [isFilledString, ENDPOINT_HELP],
  timeoutMs: [(value) => isWholeNumber(value, 1), "a whole number of milliseconds, 1 or higher"],
  types: [
    isTypeList,
    'a list of at least one { id, label }, each with its own id, such as { id: "bug", label: "Bug" }',
  ],
  maxMessageLength: [(value) => isWholeNumber(value, 1), "a whole number, 1 or higher"],
  capture: [isObject, "an object"],
  frames: [isObject, "an object"],
};

const FRAME_RULES: Record<keyof FrameOptions, Rule> = {
  sameOrigin: [(value) => typeof value === "boolean", "true or false"],
  allowedOrigins: [
    (value) => Array.isArray(value) && value.every(isExactOrigin),
    'a list of exact origins without a path, such as "https://widgets.example.internal"',
  ],
};

/** Checks everything the host passed to init() and fills in the defaults. */
export function resolveConfig(options: InitOptions): Config {
  const resolved = resolveOptions("", options ?? {}, DEFAULTS, RULES);
  if (!resolved.endpoint) throw new Error(`[wrongclick] endpoint must be ${ENDPOINT_HELP}.`);
  return {
    ...resolved,
    capture: resolveCapture(resolved.capture),
    frames: resolveOptions("frames.", resolved.frames, FRAME_DEFAULTS, FRAME_RULES),
  };
}

function isTypeList(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return false;
  const areComplete = value.every(
    (type) => isObject(type) && isFilledString(type.id) && isFilledString(type.label),
  );
  return areComplete && new Set(value.map((type) => type.id)).size === value.length;
}
