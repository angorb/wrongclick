import { expect, test } from "vitest";
import { parseMessage } from "../../src/frames/messages";

const open = { type: "open", point: { x: 1, y: 2 } };

test("F4: accepts a well-formed message", () => {
  expect(parseMessage({ channel: "wrongclick", message: open })).toEqual(open);
});

test.each([
  ["no data", undefined],
  ["a string", "wrongclick"],
  ["another channel", { channel: "other", message: open }],
  ["no message", { channel: "wrongclick" }],
  ["an unknown type", { channel: "wrongclick", message: { type: "submit" } }],
  ["a missing point", { channel: "wrongclick", message: { type: "open" } }],
  [
    "a text coordinate",
    { channel: "wrongclick", message: { type: "open", point: { x: "1", y: 2 } } },
  ],
  [
    "an infinite coordinate",
    { channel: "wrongclick", message: { type: "open", point: { x: 1, y: Infinity } } },
  ],
])("F4: rejects %s", (_name, data) => {
  expect(parseMessage(data)).toBeNull();
});
