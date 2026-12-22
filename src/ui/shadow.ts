import type { Theme } from "../config";
import { styles } from "./styles";

export const UI_TAG = "wrongclick-ui";

/** Creates our element with an empty, styled shadow root (I1). The caller adds it to the page. */
export function createShadow(doc: Document, theme: Theme): { host: HTMLElement; root: ShadowRoot } {
  const view = doc.defaultView as Window & typeof globalThis;
  const host = doc.createElement(UI_TAG);
  host.setAttribute("data-theme", theme);
  const root = host.attachShadow({ mode: "open" });
  // A constructed stylesheet needs no CSP exception (I2). It only works in the document whose
  // window created it.
  const sheet = new view.CSSStyleSheet();
  sheet.replaceSync(styles);
  root.adoptedStyleSheets = [sheet];
  return { host, root };
}
