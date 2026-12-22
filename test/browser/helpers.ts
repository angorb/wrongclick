import { test as base, expect, type Frame, type Page } from "@playwright/test";

/** What test/fixtures/record.js collects about the events that reach the host page. */
interface SeenEvents {
  contextmenu: { prevented: boolean }[];
  keydown: number;
  click: number;
}

declare global {
  interface Window {
    reportCspViolation(text: string): void;
    seen: SeenEvents;
    wrongclick: { destroy(): void };
  }
}

export const test = base.extend<{ cspViolations: string[] }>({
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

export async function centerOf(page: Page, selector: string): Promise<{ x: number; y: number }> {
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
