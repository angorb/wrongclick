import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Frame, Page } from "@playwright/test";
import type { CaptureOptions, WrongclickPayload } from "../../src/index";
import {
  altRightClickOn,
  expect,
  fixture,
  idOfReportedElement,
  innermostFrame,
  openFixture,
  sendReport,
  test,
} from "./helpers";

/** For each fixture: which frame has the element, which one shows the UI, and the element. */
interface Target {
  frame?: (page: Page) => Frame;
  owner?: (page: Page) => Frame;
  selector?: string;
  /** When the page must come from a particular host. */
  origin?: string;
}
const main = (page: Page) => page.frame("main") as Frame;
const inner = { frame: innermostFrame };
const TARGETS: Record<string, Target> = {
  "controls.html": { selector: "#bar" },
  "dialog.html": {},
  "focus-trap.html": {},
  "frameset.html": { frame: main, owner: main },
  "frameset-mixed.html": { frame: innermostFrame, owner: main },
  "hostile.html": {},
  "iframe-cross.html": inner,
  "iframe-domain.html": { ...inner, origin: "http://a.corp.test" },
  "iframe-nested.html": inner,
  "iframe-same.html": inner,
  "iframe-scaled.html": inner,
  "legacy.windows-1252.html": {},
  "order.html": {},
  "picker.html": { selector: "#link" },
  "plain.html": {},
};
/** Fixtures that can't be in the list above, and what covers them. */
const ELSEWHERE: Record<string, string> = {
  "child.html": "the content of the iframe fixtures",
  "child-connected.html": "the content of the iframe fixtures",
  "child-domain.html": "the content of the iframe fixtures",
  "child-own-init.html": "the content of the iframe fixtures",
  "nested.html": "the content of the iframe fixtures",
  "frameset-cross-only.html": "must keep the native menu (L1 F7)",
  "iframe-cross-unlisted.html": "must keep the native menu (F4 F7)",
  "iframe-domain-refused.html": "must keep the native menu (L7)",
  "iframe-app.html": "init() runs inside the frame (F9)",
  "legacy.html": "legacy.spec.ts, with each old library",
};

test("criterion 2: no fixture is forgotten", async () => {
  const files = await readdir(join(import.meta.dirname, "../fixtures"));
  const pages = files.filter((file) => file.endsWith(".html"));
  expect([...Object.keys(TARGETS), ...Object.keys(ELSEWHERE)].sort()).toEqual(pages.sort());
});

for (const [name, target] of Object.entries(TARGETS)) {
  test(`criterion 2 and 7: the reported element can be found again in ${name}`, async ({
    page,
    cspViolations,
  }) => {
    const { frame, owner, selector = "#save", origin = "" } = target;
    await page.goto(origin + fixture(name));
    const container = frame?.(page) ?? page;
    await container.locator(selector).scrollIntoViewIfNeeded();
    await altRightClickOn(page, container, selector);
    const payload = await sendReport(page, owner?.(page) ?? page);
    expect(`#${await idOfReportedElement(page, payload)}`).toBe(selector);
    expect(cspViolations).toEqual([]);
  });
}

/**
 * Reports every element on the page, also inside shadow roots, through the real menu and
 * form. Checks each selector and returns the payloads.
 */
function reportEverything(page: Page, capture: CaptureOptions): Promise<WrongclickPayload[]> {
  return page.evaluate(async (options) => {
    const payloads: WrongclickPayload[] = [];
    let onSent = () => {};
    window.wrongclick = Wrongclick.init({
      capture: options,
      transport: async (payload) => {
        payloads.push(payload);
      },
      onSuccess: () => onSent(),
    });

    const findAll = (root: Document | ShadowRoot): Element[] =>
      [...root.querySelectorAll("*")].flatMap((element) => [
        element,
        ...(element.shadowRoot ? findAll(element.shadowRoot) : []),
      ]);
    for (const element of findAll(document)) {
      window.wrongclick.openFor(element);
      const ui = document.querySelector("wrongclick-ui")?.shadowRoot as ShadowRoot;
      ui.querySelector<HTMLElement>("[role=menuitem]")?.click();
      (ui.querySelector("textarea") as HTMLTextAreaElement).value = "x";
      const sent = new Promise<void>((resolve) => {
        onSent = resolve;
      });
      ui.querySelector<HTMLElement>(".primary")?.click();
      await sent;
      // Lets the form finish. Until then it would refuse to be replaced.
      await new Promise((resolve) => setTimeout(resolve));

      const { selector, shortSelector, shadowPath } = (payloads.at(-1) as WrongclickPayload)
        .element;
      let root: Document | ShadowRoot = document;
      for (const host of shadowPath ?? [])
        root = root.querySelector(host)?.shadowRoot as ShadowRoot;
      for (const candidate of [selector, shortSelector]) {
        const found = [...root.querySelectorAll(candidate)];
        if (found.length !== 1 || found[0] !== element) throw new Error(`Wrong: ${candidate}`);
      }
    }
    return payloads;
  }, capture);
}

for (const formValuesScope of ["element", "form"] as const) {
  test(`criterion 2 and 4: scope "${formValuesScope}": every element, and only permitted values`, async ({
    page,
  }) => {
    await openFixture(page, "controls.html");
    // Values that aren't text can't contain the word TYPED.
    const typed = /TYPED|987654321|2031-07-09|abcde1/i;

    const off = await reportEverything(page, { formValuesScope });
    expect(off.length).toBeGreaterThan(70);
    expect(JSON.stringify(off)).not.toMatch(typed);
    expect(JSON.stringify(off)).not.toContain("SECRET");

    const marked = await reportEverything(page, { formValues: "marked", formValuesScope });
    // The only mark on this page is inside the private area, which wins.
    expect(JSON.stringify(marked)).not.toMatch(typed);
    expect(JSON.stringify(marked)).not.toContain("SECRET");

    const all = await reportEverything(page, { formValues: "all", formValuesScope });
    expect(JSON.stringify(all)).not.toContain("SECRET");
    const captured = new Set(
      all
        .flatMap(({ element }) => element.formValues ?? [])
        .map((value) => value.name || value.type),
    );
    expect([...captured].sort()).toEqual([
      "box",
      "color",
      "contenteditable",
      "date",
      "email",
      "many",
      "notes",
      "number",
      "one",
      "radio",
      "search",
      "tel",
      "text",
      "url",
    ]);
    // Values are only in formValues, never in the text or attributes of any element.
    const withoutValues = all.map(({ element }) => ({ ...element, formValues: null }));
    expect(JSON.stringify(withoutValues)).not.toMatch(typed);
  });
}

test("criterion 3: a plain right-click is the same with and without the module", async ({
  page,
}) => {
  const record = async (withModule: boolean) => {
    await page.goto(fixture("order.html"));
    await page.evaluate((keep) => {
      if (!keep) window.wrongclick.destroy();
      const events: unknown[] = [];
      const selectionChanges: unknown[] = [];
      Object.assign(window, { events, selectionChanges });
      // Counted separately, because browsers send it at varying moments after the click.
      document.addEventListener("selectionchange", () => selectionChanges.push(1));
      for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "auxclick"]) {
        window.addEventListener(type, (event) => events.push([type, event.defaultPrevented]));
      }
      for (const type of ["contextmenu", "focusin"]) {
        document.addEventListener(type, (event) => events.push([type, event.defaultPrevented]));
      }
    }, withModule);
    const nodes = await page.evaluate(() => document.querySelectorAll("*").length);
    for (const selector of ["[name=qty]", "#total"]) {
      await page.locator(selector).click({ button: "right" });
      // Time for the selectionchange event.
      await page.waitForTimeout(150);
    }
    return page.evaluate(
      (before) => ({
        events: (window as unknown as { events: unknown[] }).events,
        selectionChanges: (window as unknown as { selectionChanges: unknown[] }).selectionChanges
          .length,
        focused: document.activeElement?.getAttribute("name"),
        addedNodes: document.querySelectorAll("*").length - before,
      }),
      nodes,
    );
  };
  const without = await record(false);
  expect(JSON.stringify(without.events)).toContain('["contextmenu",false]');
  expect(await record(true)).toEqual(without);
});
