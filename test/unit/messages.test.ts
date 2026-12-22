import { describe, expect, test } from "vitest";
import { parseMessage } from "../../src/frames/messages";

const formValue = {
  selector: "input",
  name: "qty",
  label: null,
  type: "checkbox",
  value: "on",
  checked: true,
  truncated: false,
};
const element = {
  selector: "html > body > b",
  shortSelector: "#a",
  shadowPath: ["div"],
  tag: "b",
  text: "text",
  attributes: { id: "a" },
  rect: { x: 1, y: 2, width: 3, height: 4 },
  formValues: [formValue, { ...formValue, value: ["a", "b"], checked: undefined }],
};
const frame = {
  pageUrl: "https://a.test/",
  path: [{ selector: "iframe", shadowPath: null, url: "https://a.test/" }],
  url: "https://a.test/",
  title: "A",
};
const open = {
  type: "open",
  point: { x: 1, y: 2 },
  rect: { x: 1, y: 2, width: 3, height: 4 },
  target: { element, frame },
};
const parse = (message: unknown) => parseMessage({ channel: "wrongclick", message });

test.each(["hello", "ready", "opened", "closed", "bye"])("F4: accepts %s", (type) => {
  expect(parse({ type })).toEqual({ type });
});

test("F4: accepts a complete open message", () => {
  expect(parse(open)).toEqual(open);
  expect(parse({ ...open, rect: null })).toMatchObject({ rect: null });
});

test("F4: drops everything it doesn't know", () => {
  const extra = { ...open, endpoint: "/evil", target: { element: { ...element, x: 1 }, frame } };
  expect(parse(extra)).toEqual(open);
});

describe("F4: rejects", () => {
  test.each([
    ["no data", undefined],
    ["a string", "wrongclick"],
    ["another channel", { channel: "other", message: open }],
    ["no message", { channel: "wrongclick" }],
  ])("F4: %s", (_name, data) => {
    expect(parseMessage(data)).toBeNull();
  });

  const withElement = (change: object) => ({
    ...open,
    target: { frame, element: { ...element, ...change } },
  });
  const withFrame = (change: object) => ({
    ...open,
    target: { element, frame: { ...frame, ...change } },
  });
  test.each([
    ["an unknown type", { type: "submit" }],
    ["a missing point", { ...open, point: undefined }],
    ["a text coordinate", { ...open, point: { x: "1", y: 2 } }],
    ["an infinite coordinate", { ...open, point: { x: 1, y: Number.POSITIVE_INFINITY } }],
    ["a missing target", { ...open, target: undefined }],
    ["a number as selector", withElement({ selector: 1 })],
    ["a string as shadow path", withElement({ shadowPath: "div" })],
    ["an object as text", withElement({ text: {} })],
    ["a list as attributes", withElement({ attributes: ["id"] })],
    ["an object as attribute", withElement({ attributes: { id: {} } })],
    ["a missing rect", withElement({ rect: null })],
    ["an object as form values", withElement({ formValues: {} })],
    ["a wrong form value", withElement({ formValues: [{ ...formValue, value: 1 }] })],
    ["a wrong checked", withElement({ formValues: [{ ...formValue, checked: "yes" }] })],
    ["a missing frame", { ...open, target: { element } }],
    ["a wrong frame path", withFrame({ path: [{ selector: "iframe" }] })],
    ["a number as url", withFrame({ url: 1 })],
  ])("F4: %s", (_name, message) => {
    expect(parse(message)).toBeNull();
  });
});
