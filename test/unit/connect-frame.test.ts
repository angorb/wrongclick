import { expect, test } from "vitest";
import { connectFrame } from "../../src/connect-frame";

test.each([
  ["no options", undefined, "parentOrigin"],
  ["a wildcard", { parentOrigin: "*" }, "parentOrigin"],
  ["a path", { parentOrigin: "https://a.test/app" }, "parentOrigin"],
  ["the null origin", { parentOrigin: "null" }, "parentOrigin"],
  [
    "a wrong capture option",
    { parentOrigin: "https://a.test", capture: { formValues: "some" } },
    "capture.formValues",
  ],
  [
    "a wrong shouldTrigger",
    { parentOrigin: "https://a.test", shouldTrigger: true },
    "shouldTrigger",
  ],
  [
    "a wildcard child origin",
    { parentOrigin: "https://a.test", allowedOrigins: ["*"] },
    "allowedOrigins",
  ],
  [
    "settings that belong in the parent",
    { parentOrigin: "https://a.test", endpoint: "/" },
    "endpoint",
  ],
])("F3 F4: rejects %s and names the option", (_name, options, name) => {
  expect(() => connectFrame(options as never)).toThrow(`[wrongclick] ${name} `);
});
