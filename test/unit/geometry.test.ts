import { afterEach, expect, test } from "vitest";
import { pointFromFrame } from "../../src/frames/geometry";

afterEach(() => document.body.replaceChildren());

function addFrame(css: string): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  frame.style.cssText = `position: fixed; left: 100px; top: 50px; width: 200px; height: 100px; ${css}`;
  document.body.append(frame);
  return frame;
}

test("F2: adds the frame's border and padding", () => {
  const frame = addFrame("border: 5px solid; padding: 10px 20px");
  expect(pointFromFrame(frame, { x: 1, y: 2 })).toEqual({ x: 126, y: 67 });
});

test("F2: applies the frame's CSS scale", () => {
  const frame = addFrame("border: 0; transform: scale(2); transform-origin: 0 0");
  expect(pointFromFrame(frame, { x: 10, y: 20 })).toEqual({ x: 120, y: 90 });
});
