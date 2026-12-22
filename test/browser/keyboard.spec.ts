import type { Page } from "@playwright/test";
import type { InitOptions } from "../../src/index";
import { altRightClickOn, expect, openFixture, test } from "./helpers";

const OPTIONS: Partial<InitOptions> = {
  capture: { formValues: "marked", formValuesScope: "form" },
  fields: [{ id: "consent", label: "You may call me", type: "checkbox" }],
};

/** What has the focus in our UI: its label or text. */
function focused(page: Page): Promise<string | undefined> {
  return page.locator("wrongclick-ui").evaluate((host) => {
    const element = host.shadowRoot?.activeElement as HTMLInputElement | null;
    return (element?.labels?.[0] ?? element)?.textContent?.trim();
  });
}

/**
 * Makes the browser's own Tab key skip everything except text fields, like Safari on a Mac
 * does by default. The WebKit build that the tests use doesn't do that.
 */
async function skipLikeSafari(page: Page): Promise<void> {
  await page.locator("wrongclick-ui .panel").evaluate((panel) => {
    for (const element of panel.querySelectorAll<HTMLElement>("button, input, summary")) {
      element.tabIndex = -1;
    }
  });
}

test("WCAG: Tab reaches every control, also when the browser would skip buttons", async ({
  page,
}) => {
  await openFixture(page, "order.html", OPTIONS);
  await altRightClickOn(page, page, "#save");
  await skipLikeSafari(page);
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe("Bug report");
  await page.keyboard.press("Shift+Tab");
  expect(await focused(page)).toBe("Note");
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe("Bug report");
  await page.keyboard.press("Enter");

  await skipLikeSafari(page);
  await page.keyboard.type("Broken");
  const order = ["You may call me", "Include form values", "Show form values (2)"];
  order.push("Submit", "Cancel", "Message");
  for (const name of order) {
    await page.keyboard.press("Tab");
    expect(await focused(page)).toBe(name);
  }
  for (const name of order.slice(0, -1).reverse()) {
    await page.keyboard.press("Shift+Tab");
    expect(await focused(page)).toBe(name);
  }

  // The question about discarding replaces the buttons.
  await page.keyboard.press("Escape");
  expect(await focused(page)).toBe("Keep writing");
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe("Discard");
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe("Message");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");

  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  expect(await focused(page)).toBe("Submit");
  const sent = page.waitForRequest("**/api/feedback");
  await page.keyboard.press("Enter");
  expect((await sent).postDataJSON().message).toBe("Broken");
});
