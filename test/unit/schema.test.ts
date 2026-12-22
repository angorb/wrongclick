import Ajv from "ajv";
import { expect, test } from "vitest";
import schema from "../../schema/payload.schema.json";
import { resolveCapture } from "../../src/capture/options";
import { capturePage } from "../../src/capture/page";
import { captureForParent, captureTarget, targetFromFrame } from "../../src/capture/target";
import type { WrongclickPayload } from "../../src/index";
import { buildPayload, createReportId, type ReportInput } from "../../src/report/payload";
import { addFrame, addShadow, byId, render } from "./dom";

/** Also rejects properties the schema doesn't mention, so it can't fall behind the code. */
function closed(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(closed);
  if (typeof node !== "object" || node === null) return node;
  const copy = Object.fromEntries(Object.entries(node).map(([key, value]) => [key, closed(value)]));
  return "properties" in copy && "type" in copy ? { ...copy, additionalProperties: false } : copy;
}

const isDate = (text: string) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(text);
const ajv = new Ajv({ allErrors: true, allowUnionTypes: true, formats: { "date-time": isDate } });
const validate = ajv.compile(schema);
const validateClosed = ajv.compile(closed(schema) as object);

function payloadFor(element: Element, extra: Partial<ReportInput> = {}): WrongclickPayload {
  return buildPayload({
    reportId: createReportId(),
    type: "bug",
    message: "Broken",
    fields: {},
    capturedAt: new Date(),
    submittedAt: new Date(),
    page: capturePage(window),
    target: captureTarget(element, window, resolveCapture({ formValues: "all" })),
    includeFormValues: true,
    context: {},
    ...extra,
  });
}

const CASES: [string, () => WrongclickPayload][] = [
  ["a plain element", () => payloadFor(render("<b id=target>x</b>"))],
  ["values left out", () => payloadFor(render("<b id=target>x</b>"), { includeFormValues: false })],
  [
    "every kind of form value",
    () =>
      payloadFor(
        render(`<form id=target><input name=a><input type=checkbox><select multiple>
          <option selected>1</option></select><p contenteditable>x</p></form>`),
      ),
  ],
  [
    "a shadow root in a frame",
    () => {
      const doc = addFrame("<title>T</title><div id=host></div>");
      return payloadFor(byId("a", addShadow(byId("host", doc), "<i id=a></i>")));
    },
  ],
  [
    "a private connected frame",
    () => {
      const wrapper = render("<div id=target data-wrongclick-private></div>");
      const doc = addFrame("<b id=a>x</b>", wrapper);
      const view = doc.defaultView as Window;
      const target = captureForParent(byId("a", doc), view, resolveCapture());
      return payloadFor(wrapper, {
        target: targetFromFrame(wrapper.firstElementChild as Element, target, window),
      });
    },
  ],
  [
    "extra fields and context",
    () =>
      payloadFor(render("<b id=target>x</b>"), {
        fields: { severity: "high", consent: false },
        context: { userId: 1, roles: ["a"] },
      }),
  ],
];

test.each(CASES)("section 5: the schema describes %s completely", (_name, create) => {
  const payload = create();
  validateClosed(payload);
  expect(validateClosed.errors).toBeNull();
});

const plain = () => payloadFor(render("<b id=target>x</b>"));

test("section 5: the schema accepts properties that a later version may add", () => {
  expect(validate({ ...plain(), added: 1 })).toBe(true);
});

test.each([
  ["another version", { schemaVersion: 2 }],
  ["a missing message", { message: undefined }],
  ["a wrong report id", { reportId: "1" }],
  ["a wrong date", { capturedAt: "yesterday" }],
  ["a missing frame", { frame: undefined }],
  ["an unfinished element", { element: { tag: "b" } }],
  ["a list as field answer", { fields: { a: ["x"] } }],
  ["a list as context", { context: [] }],
])("section 5: the schema rejects %s", (_name, change) => {
  expect(validate(JSON.parse(JSON.stringify({ ...plain(), ...change })))).toBe(false);
});
