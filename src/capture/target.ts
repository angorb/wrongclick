import type { FrameTarget } from "../frames/messages";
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
  const view = windowOf(element);
  const frame = view === root ? null : { path: framePath(view, root), ...describePage(view) };
  return {
    element: captureElement(element, options),
    frame: frame && { ...frame, crossOrigin: false },
  };
}

/** The connected frame's side: the same capture, relative to the page in the frame. */
export function captureForParent(
  element: Element,
  root: Window,
  options: ResolvedCapture,
): FrameTarget {
  const view = windowOf(element);
  return {
    element: captureElement(element, options),
    frame: { pageUrl: root.location.href, path: framePath(view, root), ...describePage(view) },
  };
}

/** The parent's side: adds the way from the `root` window to the frame that sent the target. */
export function targetFromFrame(
  frame: Element,
  target: FrameTarget,
  root: Window,
): { element: ElementDetails; frame: FrameDetails } {
  const { pageUrl, path, url, title } = target.frame;
  const inPrivateArea = isPrivate(frame);
  return {
    element: inPrivateArea ? withoutPrivateParts(target.element) : target.element,
    frame: {
      path: [...framePath(windowOf(frame), root), describeFrame(frame, pageUrl), ...path],
      url,
      title: inPrivateArea ? null : title,
      crossOrigin: (frame as HTMLIFrameElement).contentDocument === null,
    },
  };
}

/** The same for a connected frame in between: the result goes on to its own parent (F13). */
export function relayTarget(frame: Element, target: FrameTarget, root: Window): FrameTarget {
  const { element, frame: details } = targetFromFrame(frame, target, root);
  const { path, url, title } = details;
  return { element, frame: { pageUrl: root.location.href, path, url, title } };
}

/** The frame can't see that its iframe is in a private area, so the parent applies P3. */
function withoutPrivateParts(element: ElementDetails): ElementDetails {
  const attributes: Record<string, string> = {};
  for (const name of ["id", "class"]) {
    const value = element.attributes[name];
    if (value !== undefined) attributes[name] = value;
  }
  return {
    ...element,
    // It is either an ID selector or built from a test attribute, which is private here.
    shortSelector: element.shortSelector.startsWith("#") ? element.shortSelector : element.selector,
    text: null,
    attributes,
    formValues: element.formValues && [],
  };
}

function framePath(view: Window, root: Window): FrameDetails["path"] {
  const path: FrameDetails["path"] = [];
  let current = view;
  while (current !== root && current.frameElement) {
    path.unshift(describeFrame(current.frameElement, current.location.href));
    current = current.parent;
  }
  return path;
}

function describeFrame(frame: Element, url: string): FrameDetails["path"][number] {
  return { selector: buildSelector(frame), shadowPath: shadowPath(frame), url };
}

function describePage(view: Window): { url: string; title: string | null } {
  const isHidden = view.frameElement !== null && isPrivate(view.frameElement);
  return { url: view.location.href, title: isHidden ? null : read(view.document, "title") };
}
