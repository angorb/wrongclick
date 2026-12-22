import { expect, test } from "vitest";
import { resolveConfig } from "../../src/config";

test("section 7: has the documented defaults", () => {
  const config = resolveConfig({ endpoint: "/api/feedback" });
  expect(config).toMatchObject({ timeoutMs: 15000, maxMessageLength: 5000 });
  expect(config.types.map((type) => type.id)).toEqual(["bug", "suggestion", "feature", "note"]);
  expect(config.capture.formValues).toBe("off");
  expect(config.frames.allowedOrigins).toEqual([]);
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
  ["a misspelled option", { endpoint: "/a", endPoint: "/b" }, "endPoint"],
])("section 7: rejects %s and names the option", (_name, options, name) => {
  expect(() => resolveConfig(options as never)).toThrow(`[wrongclick] ${name} `);
});

test("section 7: rejects init() without options", () => {
  expect(() => resolveConfig(undefined as never)).toThrow("[wrongclick] endpoint ");
});
