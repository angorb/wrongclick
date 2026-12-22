import type { Page } from "@playwright/test";
import { defaultLabels } from "../../src/ui/labels";
import { altRightClickOn, expect, openFixture, test } from "./helpers";

interface Announcement {
  text: string;
  /** Milliseconds since the focus last moved. */
  sinceFocus: number;
  /** Whether the region was in the page, in the same place, since the menu opened. */
  isSameRegion: boolean;
}

/**
 * Records what a screen reader gets to hear. VoiceOver loses a text that appears together with
 * a focus change, or in a region that was just added or moved. This can't show that a screen
 * reader really reads it: CONTRIBUTING.md has the manual check.
 */
async function record(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const announcements: unknown[] = [];
    Object.assign(window, { announcements });
    let lastFocus = 0;
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (options) {
      const root = attach.call(this, options);
      const first = new Map<string, Element>();
      const moved = new Set<Node>();
      root.addEventListener("focusin", () => {
        lastFocus = performance.now();
      });
      new MutationObserver((records) => {
        for (const { type, removedNodes, target } of records) {
          for (const node of removedNodes) if (node.nodeType === 1) moved.add(node);
          const region = (target as Element).closest?.("[role=alert], [role=status]");
          if (type !== "childList" || !region?.textContent) continue;
          const role = region.getAttribute("role") as string;
          announcements.push({
            text: region.textContent,
            sinceFocus: performance.now() - lastFocus,
            isSameRegion: first.get(role) === region && !moved.has(region),
          });
        }
        for (const region of root.querySelectorAll("[role=alert], [role=status]")) {
          const role = region.getAttribute("role") as string;
          if (!first.has(role)) first.set(role, region);
        }
      }).observe(root, { childList: true, subtree: true });
      return root;
    };
  });
}

async function expectAnnounced(page: Page, text: string): Promise<void> {
  const find = () =>
    page.evaluate((wanted) => {
      const all = (window as unknown as { announcements: Announcement[] }).announcements;
      return all.filter((announcement) => announcement.text === wanted).at(-1);
    }, text);
  await expect.poll(find, { message: text }).toBeTruthy();
  const announcement = (await find()) as Announcement;
  expect(announcement.isSameRegion, text).toBe(true);
  expect(announcement.sinceFocus, text).toBeGreaterThan(200);
}

test("WCAG: every message is announced after the focus has moved", async ({ page }) => {
  await record(page);
  await openFixture(page, "order.html", {
    fields: [{ id: "a", label: "Place", type: "text", required: true }],
  });
  await page.route("**/api/feedback", (route) => route.fulfill({ status: 500 }));
  await altRightClickOn(page, page, "#total");
  await expectAnnounced(page, defaultLabels.menu);

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const submit = page.getByRole("button", { name: "Submit" });
  await submit.press("Enter");
  await expectAnnounced(page, defaultLabels.messageMissing);
  await page.keyboard.type("Broken");
  await submit.press("Enter");
  await expectAnnounced(page, defaultLabels.fieldMissing.replace("{field}", "Place"));
  await page.keyboard.type("Here");

  await page.keyboard.press("Escape");
  await expectAnnounced(page, defaultLabels.confirmDiscard);
  await page.keyboard.press("Enter");

  await submit.press("Enter");
  await expectAnnounced(page, defaultLabels.errorStatus.replace("{status}", "500"));
  await page.unroute("**/api/feedback");
  await page.getByRole("button", { name: "Try again" }).press("Enter");
  await expectAnnounced(page, defaultLabels.success);
});
