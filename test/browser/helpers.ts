import { test as base, expect, type Frame, type Page } from "@playwright/test";
import type * as WrongclickModule from "../../src/index";
import type { InitOptions, WrongclickPayload } from "../../src/index";

/** What test/fixtures/record.js collects about the events that reach the host page. */
interface SeenEvents {
  contextmenu: { prevented: boolean }[];
  keydown: number;
  click: number;
}

declare global {
  /** The global of the script-tag build. */
  var Wrongclick: typeof WrongclickModule;
  interface Window {
    reportCspViolation(text: string): void;
    seen: SeenEvents;
    wrongclick: WrongclickModule.WrongclickInstance;
    connection: { destroy(): void };
  }
}

export const test = base.extend<{ cspViolations: string[]; pageErrors: string[] }>({
  // Collects errors that reached the host page. Only runs in tests that ask for it.
  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await use(errors);
  },

  // Collects Content Security Policy violations from the page and all of its frames.
  cspViolations: [
    async ({ page }, use) => {
      const violations: string[] = [];
      await page.exposeFunction("reportCspViolation", (text: string) => violations.push(text));
      await page.addInitScript(() => {
        window.addEventListener("securitypolicyviolation", (event) => {
          // Firefox asks for a favicon on its own. That isn't something our code does.
          if (event.blockedURI.endsWith("/favicon.ico")) return;
          window.reportCspViolation(`${event.violatedDirective} ${event.blockedURI}`);
        });
      });
      await use(violations);
    },
    { auto: true },
  ],
});

export { expect };

export function fixture(name: string): string {
  return `/test/fixtures/${name}`;
}

/** Opens a fixture page, with extra init() options if needed. */
export async function openFixture(
  page: Page,
  name: string,
  options: Partial<InitOptions> = {},
): Promise<void> {
  const query = encodeURIComponent(JSON.stringify(options));
  await page.goto(`${fixture(name)}?options=${query}`);
}

export async function altRightClickOn(
  page: Page,
  owner: Page | Frame,
  selector: string,
): Promise<void> {
  const { x, y } = await centerOf(owner, selector);
  await altRightClick(page, x, y);
}

/** A right-click without any key. */
export async function rightClickOn(
  page: Page,
  owner: Page | Frame,
  selector: string,
): Promise<void> {
  const { x, y } = await centerOf(owner, selector);
  await page.mouse.move(x, y);
  await page.mouse.click(x, y, { button: "right" });
}

export function seenBy(owner: Page | Frame): Promise<SeenEvents> {
  return owner.evaluate(() => window.seen);
}

/** The last frame in the list, which is the innermost one in every fixture. */
export function innermostFrame(page: Page): Frame {
  return page.frames().at(-1) as Frame;
}

/** Alt + right-click at page coordinates, exactly as a user's mouse would do it. */
export async function altRightClick(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.move(x, y);
  await page.keyboard.down("Alt");
  await page.mouse.click(x, y, { button: "right" });
  await page.keyboard.up("Alt");
}

/** Works for elements in frames too: boundingBox() is always relative to the top page. */
export async function centerOf(
  page: Page | Frame,
  selector: string,
): Promise<{ x: number; y: number }> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} is not visible`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** Checks that the menu is in `owner` (the page or a frame) with its corner at the point. */
export async function expectMenuAt(owner: Page | Frame, x: number, y: number): Promise<void> {
  const menu = owner.getByRole("menu");
  await expect(menu).toBeVisible();
  // boundingBox() is always relative to the top page, also for elements in frames.
  const box = await owner.locator("wrongclick-ui .panel").boundingBox();
  expect(Math.abs((box?.x ?? Number.NaN) - x)).toBeLessThanOrEqual(1);
  expect(Math.abs((box?.y ?? Number.NaN) - y)).toBeLessThanOrEqual(1);
}

/** Picks "Bug report" with a real click and types a message with real key presses. */
export async function chooseTypeAndWrite(page: Page, owner: Page | Frame): Promise<void> {
  await owner.getByRole("menuitem", { name: "Bug report" }).click();
  await page.keyboard.type("Total is wrong");
  await expect(owner.getByRole("textbox", { name: "Message" })).toHaveValue("Total is wrong");
}

/**
 * Writes a report in the open menu, sends it and returns what was sent. `owner` is the page or
 * the frame that shows the UI.
 */
export async function sendReport(page: Page, owner: Page | Frame): Promise<WrongclickPayload> {
  await chooseTypeAndWrite(page, owner);
  const sent = page.waitForRequest("**/api/feedback");
  await owner.getByRole("button", { name: "Submit" }).click();
  const payload = (await sent).postDataJSON();
  await expect(owner.getByRole("status")).toContainText("Thank you");
  await owner.getByRole("button", { name: "Close" }).click();
  return payload;
}

/**
 * Finds the reported element again, the way a developer would: through each iframe and shadow
 * root in the payload (section 12, criterion 2). Returns its id.
 */
export async function idOfReportedElement(page: Page, payload: WrongclickPayload): Promise<string> {
  const find = (frame: Frame, shadowPath: string[] | null, selector: string) =>
    frame.evaluateHandle(
      ([hosts, target]) => {
        let root: Document | ShadowRoot = document;
        for (const host of hosts) root = root.querySelector(host)?.shadowRoot as ShadowRoot;
        const matches = root.querySelectorAll(target);
        if (matches.length !== 1) throw new Error(`${matches.length} matches for ${target}`);
        return matches[0] as Element;
      },
      [shadowPath ?? [], selector] as const,
    );

  let frame = page.mainFrame();
  for (const step of payload.frame?.path ?? []) {
    const iframe = await find(frame, step.shadowPath, step.selector);
    frame = (await iframe.contentFrame()) as Frame;
    expect(frame.url()).toBe(step.url);
  }
  const element = await find(frame, payload.element.shadowPath, payload.element.selector);
  return element.evaluate((target) => target.id);
}
