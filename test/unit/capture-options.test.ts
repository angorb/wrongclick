import { expect, test } from "vitest";
import { resolveCapture } from "../../src/capture/options";

test("section 7: has the documented defaults", () => {
  expect(resolveCapture()).toEqual({
    captureText: true,
    attributes: ["id", "class", "name", "type", "role", "title", "alt", "href", "aria-label"],
    testAttributes: ["data-testid"],
    formValues: "off",
    formValuesScope: "element",
    maxFormControls: 50,
    maxValueLength: 500,
    getSelector: undefined,
  });
});

test.each([
  ["captureText", "no"],
  ["attributes", "id"],
  ["attributes", ["bad name"]],
  ["testAttributes", [1]],
  ["formValues", "everything"],
  ["formValuesScope", "page"],
  ["maxFormControls", -1],
  ["maxValueLength", 1.5],
  ["getSelector", "css"],
  ["formvalues", "all"],
])("section 7: rejects capture.%s = %j and names the option", (name, value) => {
  expect(() => resolveCapture({ [name]: value })).toThrow(`capture.${name}`);
});
