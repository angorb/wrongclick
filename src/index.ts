export type { CaptureOptions } from "./capture/options";
export type {
  Context,
  FrameOptions,
  InitOptions,
  ReportType,
  ShouldTrigger,
  TriggerOptions,
} from "./config";
export { type ConnectFrameOptions, connectFrame, type FrameConnection } from "./connect-frame";
export { init, type WrongclickInstance } from "./init";
export type * from "./payload-types";
export type { SendError } from "./report/send";
export type { FieldAnswers, ReportField } from "./report-fields";
export type { Labels } from "./ui/labels";
