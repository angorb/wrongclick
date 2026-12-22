import { type CaptureOptions, type ResolvedCapture, resolveCapture } from "./capture/options";
import {
  isFilledString,
  isFunction,
  isObject,
  isOneOf,
  isOriginList,
  isWholeNumber,
  ORIGINS_HELP,
  type Rule,
  resolveOptions,
} from "./options";
import type { WrongclickPayload } from "./payload-types";
import { FIELDS_HELP, isFieldList, type ReportField } from "./report-fields";
import { defaultLabels, type Labels } from "./ui/labels";

export interface ReportType {
  id: string;
  label: string;
  /** Extra form fields for this type only, shown after the ones for every type. */
  fields?: ReportField[];
}

export interface TriggerOptions {
  /** "modifier" (default), "always" or "picker". */
  mode?: "modifier" | "always" | "picker";
  /** "alt" (default), "ctrl" or "shift". In "always" mode it gives the native menu. */
  modifier?: "alt" | "ctrl" | "shift";
}

export interface FrameOptions {
  /** Set to false to ignore same-origin frames. Default true. */
  sameOrigin?: boolean;
  /** Exact origins of cross-origin frames that may call connectFrame(). */
  allowedOrigins?: string[];
}

export type Context = Record<string, unknown>;
export type ContextOption = Context | (() => Context | Promise<Context>);
export type HeadersOption =
  Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);
export type ShouldTrigger = (event: MouseEvent, element: Element) => boolean;
export type Theme = "auto" | "light" | "dark";

export interface InitOptions {
  /** Where reports are sent. Absolute, or relative to the page. Required without `transport`. */
  endpoint?: string;
  /** Extra request headers. A function is called on every attempt. */
  headers?: HeadersOption;
  /** The fetch() option of the same name. Default "same-origin". */
  credentials?: "omit" | "same-origin" | "include";
  /** How long one attempt may take, including your callbacks. Default 15000. */
  timeoutMs?: number;
  /** Replaces fetch(). Resolves on success and rejects on failure. */
  transport?: (payload: WrongclickPayload, options: { signal: AbortSignal }) => Promise<unknown>;
  /** Your own data, sent as `context`. A function is called on every attempt. */
  context?: ContextOption;
  trigger?: TriggerOptions;
  /** Return false to leave a right-click alone. May run several times per click. */
  shouldTrigger?: ShouldTrigger;
  /** The report types in the menu. Default: bug, suggestion, feature and note. */
  types?: ReportType[];
  /** Extra form fields for every type. */
  fields?: ReportField[];
  /** Default 5000 characters. */
  maxMessageLength?: number;
  capture?: CaptureOptions;
  frames?: FrameOptions;
  /** Replaces any of the texts in the UI. */
  labels?: Partial<Labels>;
  /** Default "auto", which follows the user's system. */
  theme?: Theme;
  /** Changes the payload before it is sent, or returns false to not send it. */
  beforeSend?: (
    payload: WrongclickPayload,
  ) => WrongclickPayload | false | Promise<WrongclickPayload | false>;
  onSuccess?: (payload: WrongclickPayload) => void;
  onError?: (error: unknown, payload: WrongclickPayload) => void;
}

type Callbacks = "shouldTrigger" | "transport" | "beforeSend" | "onSuccess" | "onError";

/** The options with every default filled in. */
export type Config = Required<
  Omit<InitOptions, Callbacks | "capture" | "frames" | "labels" | "trigger">
> &
  Pick<InitOptions, Callbacks> & {
    capture: ResolvedCapture;
    frames: Required<FrameOptions>;
    labels: Labels;
    trigger: Required<TriggerOptions>;
  };

const DEFAULTS: InitOptions = {
  endpoint: "",
  headers: {},
  credentials: "same-origin",
  timeoutMs: 15_000,
  context: {},
  types: [
    { id: "bug", label: "Bug report" },
    { id: "suggestion", label: "Suggestion" },
    { id: "feature", label: "Feature request" },
    { id: "note", label: "Note" },
  ],
  fields: [],
  maxMessageLength: 5000,
  theme: "auto",
};
const TRIGGER_DEFAULTS: Required<TriggerOptions> = { mode: "modifier", modifier: "alt" };
const FRAME_DEFAULTS: Required<FrameOptions> = { sameOrigin: true, allowedOrigins: [] };

const ENDPOINT_HELP = 'the address that receives reports, such as "/api/feedback"';
const OBJECT_RULE: Rule = [isObject, "an object"];
const FUNCTION_RULE: Rule = [isFunction, "a function"];

export const isContext = (value: unknown) => isObject(value) || isFunction(value);
export const CONTEXT_HELP = "an object, or a function that returns one";

const RULES: Record<keyof InitOptions, Rule> = {
  endpoint: [isFilledString, ENDPOINT_HELP],
  headers: [(value) => isObject(value) || isFunction(value), CONTEXT_HELP],
  credentials: [
    (value) => isOneOf(value, ["omit", "same-origin", "include"]),
    '"omit", "same-origin" or "include"',
  ],
  timeoutMs: [(value) => isWholeNumber(value, 1), "a whole number of milliseconds, 1 or higher"],
  transport: FUNCTION_RULE,
  context: [isContext, CONTEXT_HELP],
  trigger: OBJECT_RULE,
  shouldTrigger: FUNCTION_RULE,
  types: [
    isTypeList,
    'a list of at least one { id, label }, each with its own id, such as { id: "bug", label: "Bug" }',
  ],
  fields: [isFieldList, FIELDS_HELP],
  maxMessageLength: [(value) => isWholeNumber(value, 1), "a whole number, 1 or higher"],
  capture: OBJECT_RULE,
  frames: OBJECT_RULE,
  labels: OBJECT_RULE,
  theme: [(value) => isOneOf(value, ["auto", "light", "dark"]), '"auto", "light" or "dark"'],
  beforeSend: FUNCTION_RULE,
  onSuccess: FUNCTION_RULE,
  onError: FUNCTION_RULE,
};

const TRIGGER_RULES: Record<keyof TriggerOptions, Rule> = {
  mode: [
    (value) => isOneOf(value, ["modifier", "always", "picker"]),
    '"modifier", "always" or "picker"',
  ],
  modifier: [(value) => isOneOf(value, ["alt", "ctrl", "shift"]), '"alt", "ctrl" or "shift"'],
};

const FRAME_RULES: Record<keyof FrameOptions, Rule> = {
  sameOrigin: [(value) => typeof value === "boolean", "true or false"],
  allowedOrigins: [isOriginList, ORIGINS_HELP],
};

/** Checks everything the host passed to init() and fills in the defaults. */
export function resolveConfig(options: InitOptions): Config {
  const resolved = resolveOptions("", options ?? {}, DEFAULTS, RULES);
  if (!resolved.endpoint && !resolved.transport) {
    throw new Error(`[wrongclick] endpoint must be ${ENDPOINT_HELP}, unless you set transport.`);
  }
  for (const { fields = [] } of resolved.types ?? []) {
    // Checked together, because their answers end up in one object.
    if (!isFieldList(fields) || !isFieldList([...(resolved.fields ?? []), ...fields])) {
      throw new Error(`[wrongclick] types.fields must be ${FIELDS_HELP}.`);
    }
  }
  const labelRules = {} as Record<keyof Labels, Rule>;
  for (const name of Object.keys(defaultLabels) as (keyof Labels)[]) {
    labelRules[name] = [isFilledString, "a text"];
  }
  return {
    ...resolved,
    capture: resolveCapture(resolved.capture),
    frames: resolveOptions("frames.", resolved.frames ?? {}, FRAME_DEFAULTS, FRAME_RULES),
    labels: resolveOptions("labels.", resolved.labels ?? {}, defaultLabels, labelRules),
    trigger: resolveOptions("trigger.", resolved.trigger ?? {}, TRIGGER_DEFAULTS, TRIGGER_RULES),
  } as Config;
}

function isTypeList(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return false;
  const areComplete = value.every(
    (type) => isObject(type) && isFilledString(type.id) && isFilledString(type.label),
  );
  return areComplete && new Set(value.map((type) => type.id)).size === value.length;
}
