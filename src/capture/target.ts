import type { ElementDetails, FrameDetails } from "../payload-types";
import { read, windowOf } from "../safe-dom";
import { captureElement } from "./element";
import type { ResolvedCapture } from "./options";
import { isPrivate } from "./privacy";
import { buildSelector, shadowPath } from "./selector";

export interface CapturedTarget {
  element: ElementDetails;
  frame: FrameDetails | null;
}

/** Captures the element and the same-origin frames between it and the `root` window. */
export function captureTarget(
  element: Element,
  root: Window,
  options: ResolvedCapture,
): CapturedTarget {
  return {
    element: captureElement(element, options),
    frame: captureFrame(windowOf(element), root),
  };
}

function captureFrame(view: Window, root: Window): FrameDetails | null {
  if (view === root) return null;

  const path: FrameDetails["path"] = [];
  let current = view;
  while (current !== root && current.frameElement) {
    const frame = current.frameElement;
    path.unshift({
      selector: buildSelector(frame),
      shadowPath: shadowPath(frame),
      url: current.location.href,
    });
    current = current.parent;
  }
  return {
    path,
    url: view.location.href,
    title: view.frameElement && isPrivate(view.frameElement) ? null : read(view.document, "title"),
    crossOrigin: false,
  };
}
