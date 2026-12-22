import { afterEach, describe, expect, test } from "vitest";
import { type CaptureOptions, resolveCapture } from "../../src/capture/options";
import { capturePage } from "../../src/capture/page";
import { captureTarget } from "../../src/capture/target";
import { buildPayload, createReportId, type ReportInput } from "../../src/report/payload";
import { copyJson, serialize } from "../../src/report/serialize";
import { addFrame, addShadow, byId, render } from "./dom";

function report(element: Element, options: CaptureOptions = {}, extra: Partial<ReportInput> = {}) {
  return buildPayload({
    reportId: "id-1",
    type: "bug",
    message: "Broken",
    fields: {},
    capturedAt: new Date("2026-12-22T04:08:00Z"),
    submittedAt: new Date("2026-12-22T04:08:41Z"),
    page: capturePage(window),
    target: captureTarget(element, window, resolveCapture(options)),
    includeFormValues: true,
    context: {},
    ...extra,
  });
}

describe("section 5 payload", () => {
  test("section 5: has exactly the documented fields", () => {
    const payload = report(render("<b id=target>$240</b>"), {}, { context: { userId: "u" } });
    expect(payload).toEqual({
      schemaVersion: 1,
      reportId: "id-1",
      type: "bug",
      message: "Broken",
      fields: {},
      capturedAt: "2026-12-22T04:08:00.000Z",
      submittedAt: "2026-12-22T04:08:41.000Z",
      page: { url: location.href, title: document.title, referrer: document.referrer },
      frame: null,
      element: {
        selector: "html > body > b",
        shortSelector: "#target",
        shadowPath: null,
        tag: "b",
        text: "$240",
        attributes: { id: "target" },
        rect: expect.objectContaining({ x: expect.any(Number), width: expect.any(Number) }),
        formValues: null,
      },
      client: {
        userAgent: navigator.userAgent,
        language: navigator.language,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        viewport: { width: innerWidth, height: innerHeight },
        scroll: { x: 0, y: 0 },
        devicePixelRatio,
      },
      context: { userId: "u" },
    });
  });

  test("V7: form values become null when the user leaves them out", () => {
    const target = render("<input id=target value=typed>");
    const options: CaptureOptions = { formValues: "all" };
    expect(report(target, options).element.formValues).toHaveLength(1);
    expect(report(target, options, { includeFormValues: false }).element.formValues).toBeNull();
  });

  test("N9: every payload is a fresh copy, so changes don't leak into a retry", () => {
    const target = captureTarget(render("<b id=target>text</b>"), window, resolveCapture({}));
    const context = { user: { name: "Sam" } };
    const first = report(byId("target"), {}, { target, context });
    first.element.text = "changed";
    (first.context.user as { name: string }).name = "changed";
    expect(report(byId("target"), {}, { target, context }).element.text).toBe("text");
    expect(context.user.name).toBe("Sam");
  });

  test("L5: a page element named title doesn't replace the page title", () => {
    render("<b id=target></b><img name=title><form name=referrer></form>");
    expect(report(byId("target")).page).toMatchObject({
      title: expect.any(String),
      referrer: expect.any(String),
    });
  });
});

describe("F10 F11 frame", () => {
  test("F10: describes nested frames from the outermost in", () => {
    const outer = addFrame("<!doctype html><title>Outer</title><main></main>");
    const inner = addFrame(
      "<!doctype html><title>Inner</title><b id=target></b>",
      outer.querySelector("main") as Element,
    );
    const { frame, element } = report(byId("target", inner));
    expect(frame).toEqual({
      path: [
        { selector: "html > body > iframe", shadowPath: null, url: outer.location.href },
        { selector: "html > body > main > iframe", shadowPath: null, url: inner.location.href },
      ],
      url: inner.location.href,
      title: "Inner",
      crossOrigin: false,
    });
    expect(element.selector).toBe("html > body > b");
  });

  test("F10 S5: describes a frame inside a shadow root", () => {
    const root = addShadow(render("<div id=target></div>"), "<main></main>");
    const doc = addFrame("<!doctype html><b id=inner></b>", root.querySelector("main") as Element);
    expect(report(byId("inner", doc)).frame?.path[0]).toMatchObject({
      selector: "main > iframe",
      shadowPath: ["html > body > div"],
    });
  });

  test("P3: leaves out the title of a frame in a private area", () => {
    const area = render("<div id=target data-wrongclick-private></div>");
    const doc = addFrame("<!doctype html><title>SECRET</title><b id=inner></b>", area);
    expect(report(byId("inner", doc)).frame?.title).toBeNull();
  });
});

describe("section 12, criterion 4: typed values", () => {
  const FORM = `<form id=target title=ok><input value=TYPED><input type=password value=NEVER>
    <textarea>TYPED</textarea><select><option>TYPED</select><p contenteditable>TYPED <a href=TYPED>x</a></p>
    <label>Name <input value=TYPED></label><input autocomplete=cc-csc value=NEVER>
    <p data-wrongclick-private title=NEVER data-testid=NEVER>NEVER <input value=NEVER></p></form>`;

  test("V1 P1: no typed value appears anywhere while capture is off", () => {
    const form = render(FORM);
    for (const element of [document.documentElement, form, ...form.querySelectorAll("*")]) {
      if (element.matches("[data-wrongclick-private], [data-wrongclick-private] *")) continue;
      expect(serialize(report(element)), element.outerHTML).not.toMatch(/TYPED|NEVER/);
    }
  });

  test("V5 P3: forbidden values never appear, whatever is selected or configured", () => {
    const form = render(FORM);
    for (const formValues of ["off", "marked", "all", () => true] as const) {
      for (const formValuesScope of ["element", "form"] as const) {
        for (const element of [document.documentElement, form, ...form.querySelectorAll("*")]) {
          const text = serialize(report(element, { formValues, formValuesScope }));
          expect(text, element.outerHTML).not.toContain("NEVER");
        }
      }
    }
  });

  test("P1: with capture on, values appear only in formValues", () => {
    const payload = report(render(FORM), { formValues: "all" });
    expect(serialize(payload.element.formValues)).toContain("TYPED");
    payload.element.formValues = null;
    expect(serialize(payload)).not.toContain("TYPED");
  });
});

test("L4: report IDs are valid version 4 UUIDs, without crypto.randomUUID", () => {
  const original = crypto.randomUUID;
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  const ids = [createReportId(), createReportId()];
  Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true });
  for (const id of ids) {
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
  expect(ids[0]).not.toBe(ids[1]);
});

describe("L3 serialize", () => {
  const patched = [Array.prototype, String.prototype, Number.prototype, Date.prototype] as const;
  const originalDate = Date.prototype.toJSON;

  afterEach(() => {
    for (const prototype of patched) Reflect.deleteProperty(prototype, "toJSON");
    Date.prototype.toJSON = originalDate;
  });

  test("L3: gives correct JSON when Prototype.js has added toJSON methods", () => {
    for (const prototype of patched) {
      Object.defineProperty(prototype, "toJSON", {
        value: () => '"broken"',
        configurable: true,
        writable: true,
      });
    }
    const value = { list: [1, "a", [true, null]], when: new Date(0) };
    expect(JSON.stringify(value)).toContain("broken");
    expect(serialize(value)).toBe('{"list":[1,"a",[true,null]],"when":"1970-01-01T00:00:00.000Z"}');
  });

  test.each([
    ["special characters", { 'a"b': "é\n\u2028😀\ud800" }],
    [
      "values JSON can't hold",
      { a: undefined, b: () => 1, c: Number.NaN, d: [undefined, () => 1] },
    ],
    ["an invalid date", { a: new Date(Number.NaN) }],
    ["a class with its own toJSON", { a: { toJSON: () => ({ amount: 1 }) } }],
    ["empty containers", { a: [], b: {} }],
  ])("L3: matches JSON.stringify for %s", (_name, value) => {
    expect(serialize(value)).toBe(JSON.stringify(value));
  });

  test("L3: throws on a circular value, but allows a repeated one", () => {
    const shared = { a: 1 };
    expect(copyJson({ x: shared, y: shared })).toEqual({ x: shared, y: shared });
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(() => serialize(loop)).toThrow(/circular/);
  });
});
