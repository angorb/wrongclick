import { expect, test } from "vitest";
import { resolveConfig } from "../../src/config";

const FIELD = { id: "x", label: "X", type: "text" };

test("section 7: has the documented defaults", () => {
  const config = resolveConfig({ endpoint: "/api/feedback" });
  expect(config).toMatchObject({ timeoutMs: 15000, maxMessageLength: 5000 });
  expect(config.types.map((type) => type.id)).toEqual(["bug", "suggestion", "feature", "note"]);
  expect(config.capture.formValues).toBe("off");
  expect(config.frames).toEqual({ sameOrigin: true, allowedOrigins: [] });
  expect(config.trigger).toEqual({ mode: "modifier", modifier: "alt" });
  expect(config).toMatchObject({ credentials: "same-origin", theme: "auto", context: {} });
  expect(config.labels.submit).toBe("Submit");
});

test.each([
  ["no endpoint", {}, "endpoint"],
  ["an empty endpoint", { endpoint: " " }, "endpoint"],
  ["a text timeout", { endpoint: "/a", timeoutMs: "15s" }, "timeoutMs"],
  ["a zero timeout", { endpoint: "/a", timeoutMs: 0 }, "timeoutMs"],
  ["a zero message limit", { endpoint: "/a", maxMessageLength: 0 }, "maxMessageLength"],
  ["no types", { endpoint: "/a", types: [] }, "types"],
  ["a type without a label", { endpoint: "/a", types: [{ id: "x" }] }, "types"],
  [
    "two types with one id",
    {
      endpoint: "/a",
      types: [
        { id: "x", label: "X" },
        { id: "x", label: "Y" },
      ],
    },
    "types",
  ],
  ["a wrong capture option", { endpoint: "/a", capture: { formValues: 1 } }, "capture.formValues"],
  ["capture that isn't an object", { endpoint: "/a", capture: "all" }, "capture"],
  [
    "a wildcard origin",
    { endpoint: "/a", frames: { allowedOrigins: ["*"] } },
    "frames.allowedOrigins",
  ],
  [
    "an origin with a path",
    { endpoint: "/a", frames: { allowedOrigins: ["https://a.test/"] } },
    "frames.allowedOrigins",
  ],
  ["a text sameOrigin", { endpoint: "/a", frames: { sameOrigin: "no" } }, "frames.sameOrigin"],
  [
    "a null origin",
    { endpoint: "/a", frames: { allowedOrigins: ["null"] } },
    "frames.allowedOrigins",
  ],
  ["a text as headers", { endpoint: "/a", headers: "Bearer x" }, "headers"],
  ["a list as headers", { endpoint: "/a", headers: [] }, "headers"],
  ["an unknown credentials", { endpoint: "/a", credentials: true }, "credentials"],
  ["a transport that isn't a function", { transport: {} }, "transport"],
  ["a list as context", { endpoint: "/a", context: [] }, "context"],
  ["an unknown mode", { endpoint: "/a", trigger: { mode: "click" } }, "trigger.mode"],
  ["an unknown modifier", { endpoint: "/a", trigger: { modifier: "meta" } }, "trigger.modifier"],
  ["a wrong shouldTrigger", { endpoint: "/a", shouldTrigger: "#x" }, "shouldTrigger"],
  ["an unknown label", { endpoint: "/a", labels: { send: "Go" } }, "labels.send"],
  ["an empty label", { endpoint: "/a", labels: { submit: "" } }, "labels.submit"],
  ["an unknown theme", { endpoint: "/a", theme: "blue" }, "theme"],
  ["a wrong beforeSend", { endpoint: "/a", beforeSend: {} }, "beforeSend"],
  ["a wrong onSuccess", { endpoint: "/a", onSuccess: {} }, "onSuccess"],
  ["a wrong onError", { endpoint: "/a", onError: {} }, "onError"],
  ["fields that aren't a list", { endpoint: "/a", fields: {} }, "fields"],
  ["a field without a label", { endpoint: "/a", fields: [{ id: "x", type: "text" }] }, "fields"],
  ["an unknown field type", { endpoint: "/a", fields: [{ ...FIELD, type: "date" }] }, "fields"],
  [
    "a misspelled field setting",
    { endpoint: "/a", fields: [{ ...FIELD, needed: true }] },
    "fields",
  ],
  ["two fields with one id", { endpoint: "/a", fields: [FIELD, FIELD] }, "fields"],
  [
    "a select without options",
    { endpoint: "/a", fields: [{ ...FIELD, type: "select" }] },
    "fields",
  ],
  ["options on a text field", { endpoint: "/a", fields: [{ ...FIELD, options: [] }] }, "fields"],
  [
    "a wrong select option",
    { endpoint: "/a", fields: [{ ...FIELD, type: "select", options: ["high"] }] },
    "fields",
  ],
  [
    "a wrong field in a type",
    { endpoint: "/a", types: [{ id: "x", label: "X", fields: [{ id: "a" }] }] },
    "types.fields",
  ],
  [
    "a type that repeats a global field",
    { endpoint: "/a", fields: [FIELD], types: [{ id: "x", label: "X", fields: [FIELD] }] },
    "types.fields",
  ],
  ["a misspelled option", { endpoint: "/a", endPoint: "/b" }, "endPoint"],
])("section 7: rejects %s and names the option", (_name, options, name) => {
  expect(() => resolveConfig(options as never)).toThrow(`[wrongclick] ${name} `);
});

test("section 7: rejects init() without options", () => {
  expect(() => resolveConfig(undefined as never)).toThrow("[wrongclick] endpoint ");
});

test("N1: needs no endpoint when transport is set", () => {
  const transport = async () => {};
  expect(resolveConfig({ transport }).transport).toBe(transport);
});

test("U9: keeps the English text of labels that aren't replaced", () => {
  const { labels } = resolveConfig({ endpoint: "/a", labels: { submit: "Senden" } });
  expect(labels).toMatchObject({ submit: "Senden", cancel: "Cancel" });
});
