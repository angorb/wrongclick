import AxeBuilder from "@axe-core/playwright";
import type { Page, Request } from "@playwright/test";
import { altRightClick, centerOf, expect, fixture, seenBy, test } from "./helpers";

const MESSAGE = "Total is wrong";

/** Opens the order page, with extra init() options if needed. */
async function openPage(page: Page, options: object = {}): Promise<void> {
  const query = encodeURIComponent(JSON.stringify(options));
  await page.goto(`${fixture("order.html")}?options=${query}`);
}

async function openMenu(page: Page, selector = "#total"): Promise<void> {
  const { x, y } = await centerOf(page, selector);
  await altRightClick(page, x, y);
  await expect(page.getByRole("menu")).toBeVisible();
}

async function openForm(page: Page, selector?: string): Promise<void> {
  await openMenu(page, selector);
  await page.getByRole("menuitem", { name: "Bug report" }).click();
  await expect(messageBox(page)).toBeFocused();
}

const messageBox = (page: Page) => page.getByRole("textbox", { name: "Message" });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Starts collecting every report the page sends. */
function collectReports(page: Page): Request[] {
  const requests: Request[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/")) requests.push(request);
  });
  return requests;
}

test("goal 1: a report reaches the endpoint with the captured element", async ({
  page,
  cspViolations,
}) => {
  await openPage(page);
  const requests = collectReports(page);
  await openForm(page);
  await page.keyboard.type(MESSAGE);
  await button(page, "Submit").click();
  await expect(page.getByRole("status")).toContainText("Thank you");

  expect(requests).toHaveLength(1);
  const request = requests[0] as Request;
  expect(request.method()).toBe("POST");
  expect(await request.headerValue("content-type")).toBe("application/json");
  expect((await request.response())?.status()).toBe(204);
  expect(request.postDataJSON()).toMatchObject({
    schemaVersion: 1,
    type: "bug",
    message: MESSAGE,
    fields: {},
    page: { title: "Order 1042" },
    frame: null,
    element: {
      selector: "html > body > main > p > b",
      shortSelector: '[data-testid="order-total"]',
      text: "$240.00",
      formValues: null,
    },
    context: {},
  });
  expect(cspViolations).toEqual([]);
});

test.describe("section 3 menu and form", () => {
  test("U1 U2: lists the default types, or the configured ones", async ({ page }) => {
    await openPage(page);
    await openMenu(page);
    await expect(page.getByRole("menuitem")).toHaveText([
      "Bug report",
      "Suggestion",
      "Feature request",
      "Note",
    ]);
    await openPage(page, { types: [{ id: "typo", label: "Typo" }] });
    await openMenu(page);
    await expect(page.getByRole("menuitem")).toHaveText(["Typo"]);
  });

  test("U1: the menu and the form stay inside a small viewport", async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 420 });
    await openPage(page);
    await altRightClick(page, 395, 415);
    for (const step of ["menu", "form"]) {
      const box = await page.locator("wrongclick-ui .panel").boundingBox();
      if (!box) throw new Error(`No ${step}`);
      expect(box.x, step).toBeGreaterThanOrEqual(0);
      expect(box.y, step).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, step).toBeLessThanOrEqual(400);
      expect(box.y + box.height, step).toBeLessThanOrEqual(420);
      if (step === "menu") await page.getByRole("menuitem", { name: "Note" }).click();
    }
  });

  for (const [corner, x, y] of [
    ["the middle", 300, 200],
    ["the right edge", 760, 200],
    ["the bottom edge", 300, 560],
    ["the bottom right corner", 760, 560],
  ] as const) {
    test(`U1: no menu item looks selected when the menu opens in ${corner}`, async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 600 });
      await openPage(page);
      await altRightClick(page, x, y);
      const menu = page.getByRole("menu");
      await expect(menu).toBeFocused();
      const items = page.getByRole("menuitem");
      const selected = await items.evaluateAll((all) =>
        all.filter((item) => item.matches(":focus, :hover")).map((item) => item.textContent),
      );
      expect(selected).toEqual([]);
      expect(await menu.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("none");
      // A second click in the same place must not choose anything.
      await page.mouse.click(x, y);
      await expect(messageBox(page)).toHaveCount(0);
    });
  }

  test("U3: the form shows the type and the selected element", async ({ page }) => {
    await openPage(page);
    await openForm(page);
    await expect(page.getByRole("heading", { name: "Bug report" })).toBeVisible();
    await expect(page.locator("wrongclick-ui .target")).toContainText("$240.00");
  });

  test("U3: an empty message is not sent", async ({ page }) => {
    await openPage(page);
    const requests = collectReports(page);
    await openForm(page);
    await page.keyboard.type("   ");
    await button(page, "Submit").click();
    await expect(page.getByRole("alert")).toContainText("Write a message");
    await expect(messageBox(page)).toBeFocused();
    expect(requests).toHaveLength(0);
  });

  test("U4: highlights the element without changing it, and follows it", async ({ page }) => {
    await openPage(page);
    const html = () => page.locator("#total").evaluate((element) => element.outerHTML);
    const before = await html();
    await openMenu(page);
    const highlight = page.locator("wrongclick-ui .highlight");
    const expectAround = async () => {
      await expect
        .poll(async () => {
          const target = await page.locator("#total").boundingBox();
          const box = await highlight.boundingBox();
          return target && box && Math.abs(box.x + box.width / 2 - target.x - target.width / 2) < 1
            ? Math.abs(box.y + box.height / 2 - target.y - target.height / 2) < 1
            : false;
        })
        .toBe(true);
    };
    await expectAround();
    expect(await html()).toBe(before);
    await page.evaluate(() => document.querySelector("h1")?.remove());
    await expectAround();
    await page.evaluate(() => document.querySelector("#total")?.remove());
    await expect(highlight).toBeHidden();
  });

  test("U5: a second click while sending doesn't send again", async ({ page }) => {
    await openPage(page, { endpoint: "/api/slow", timeoutMs: 1500 });
    const requests = collectReports(page);
    await openForm(page);
    await page.keyboard.type(MESSAGE);
    await button(page, "Submit").dblclick();
    await expect(button(page, "Submit")).toBeDisabled();
    await expect(page.getByRole("status")).toContainText("Sending");
    await expect(page.getByRole("alert")).not.toBeEmpty();
    expect(requests).toHaveLength(1);
  });

  test("U6: the confirmation closes by itself and gives the focus back", async ({ page }) => {
    await openPage(page);
    await page.locator("#save").focus();
    await openForm(page);
    await page.keyboard.type(MESSAGE);
    await button(page, "Submit").click();
    await expect(page.getByRole("status")).toContainText("Thank you");
    await expect(page.locator("wrongclick-ui")).toHaveCount(0, { timeout: 8000 });
    await expect(page.locator("#save")).toBeFocused();
  });

  const waysToClose = {
    Cancel: (page: Page) => button(page, "Cancel").click(),
    Esc: (page: Page) => page.keyboard.press("Escape"),
    "a click outside": (page: Page) => page.mouse.click(2, 2),
  };
  for (const [name, close] of Object.entries(waysToClose)) {
    test(`U7: ${name} asks first when there is text`, async ({ page }) => {
      await openPage(page);
      await openForm(page);
      await page.keyboard.type(MESSAGE);
      await close(page);
      await button(page, "Keep writing").click();
      await expect(messageBox(page)).toHaveValue(MESSAGE);
      await expect(messageBox(page)).toBeFocused();
      await close(page);
      await button(page, "Discard").click();
      await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    });

    test(`U7: ${name} closes an empty form at once`, async ({ page }) => {
      await openPage(page);
      await openForm(page);
      await close(page);
      await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    });
  }

  test("U7: Esc pressed again and again never discards the text", async ({ page }) => {
    await openPage(page);
    await openForm(page);
    await page.keyboard.type(MESSAGE);
    for (let i = 0; i < 5; i++) await page.keyboard.press("Escape");
    await expect(messageBox(page)).toHaveValue(MESSAGE);
  });

  test("U7: another Alt + right-click doesn't discard the text", async ({ page }) => {
    await openPage(page);
    await openForm(page);
    await page.keyboard.type(MESSAGE);
    await altRightClick(page, 2, 2);
    await expect(messageBox(page)).toHaveValue(MESSAGE);
  });

  test("U8: the message can't be longer than the limit", async ({ page }) => {
    await openPage(page, { maxMessageLength: 5 });
    await openForm(page);
    await page.keyboard.type("1234567");
    await expect(messageBox(page)).toHaveValue("12345");
    await expect(page.locator("wrongclick-ui .counter")).toHaveText("5 / 5");
  });

  test("V7: shows captured values and lets the user leave them out", async ({ page }) => {
    await openPage(page, { capture: { formValues: "marked", formValuesScope: "form" } });
    await page.locator("[name=qty]").fill("12");
    const requests = collectReports(page);
    for (const include of [true, false]) {
      await openForm(page, "#save");
      await page.getByText("Show form values (2)").click();
      await expect(page.locator("wrongclick-ui dl")).toContainText("Quantity");
      await expect(page.locator("wrongclick-ui dl")).toContainText("12");
      await expect(page.locator("wrongclick-ui")).not.toContainText("hunter2");
      await page.getByRole("checkbox", { name: "Include form values" }).setChecked(include);
      await messageBox(page).fill(MESSAGE);
      await button(page, "Submit").click();
      await button(page, "Close").click();
    }
    const values = requests.map((request) => request.postDataJSON().element.formValues);
    expect(values[0]).toMatchObject([
      { name: "qty", label: "Quantity", value: "12" },
      { name: "rush", checked: true },
    ]);
    expect(values[1]).toBeNull();
    for (const request of requests) expect(request.postData()).not.toContain("hunter2");
  });
});

test.describe("section 12, criterion 5: failures keep the text and can be retried", () => {
  const failures = [
    { name: "N6: a server error", endpoint: "/api/error", text: "500" },
    { name: "N7: a redirect to a login page", endpoint: "/api/redirect", text: "signed out" },
    { name: "N8: a timeout", endpoint: "/api/slow", text: "too long" },
  ];
  for (const { name, endpoint, text } of failures) {
    test(`U6 ${name}`, async ({ page }) => {
      await openPage(page, { endpoint, timeoutMs: 700 });
      const requests = collectReports(page);
      await openForm(page);
      await page.keyboard.type(MESSAGE);
      await button(page, "Submit").click();
      await expect(page.getByRole("alert")).toContainText(text);
      await expect(messageBox(page)).toHaveValue(MESSAGE);
      await button(page, "Try again").click();
      await expect.poll(() => requests.length).toBe(2);
      const ids = requests.map((request) => request.postDataJSON().reportId);
      expect(ids[0]).toBe(ids[1]);
    });
  }

  test("U6: a network failure, then success with edited text", async ({ page, context }) => {
    await openPage(page);
    await openForm(page);
    await page.keyboard.type(MESSAGE);
    await context.setOffline(true);
    await button(page, "Submit").click();
    await expect(page.getByRole("alert")).toContainText("reach the server");
    await context.setOffline(false);
    await messageBox(page).fill("Edited");
    const sent = page.waitForRequest("**/api/feedback");
    await button(page, "Try again").click();
    await expect(page.getByRole("status")).toContainText("Thank you");
    expect((await sent).postDataJSON().message).toBe("Edited");
  });

  test("N9: nothing is retried automatically", async ({ page }) => {
    await openPage(page, { endpoint: "/api/error" });
    const requests = collectReports(page);
    await openForm(page);
    await page.keyboard.type(MESSAGE);
    await button(page, "Submit").click();
    await expect(page.getByRole("alert")).not.toBeEmpty();
    await page.waitForTimeout(1000);
    expect(requests).toHaveLength(1);
  });
});

test("section 4: data comes from the moment of the click, not from submit", async ({ page }) => {
  await openPage(page);
  await openForm(page);
  await page.evaluate(() => {
    history.pushState(null, "", "/other-route");
    document.title = "Other";
    document.querySelector("main")?.remove();
  });
  await page.keyboard.type(MESSAGE);
  const sent = page.waitForRequest("**/api/feedback");
  await button(page, "Submit").click();
  const payload = (await sent).postDataJSON();
  expect(payload.page.title).toBe("Order 1042");
  expect(payload.page.url).toContain("/test/fixtures/order.html");
  expect(payload.element.text).toBe("$240.00");
  expect(Date.parse(payload.submittedAt)).toBeGreaterThan(Date.parse(payload.capturedAt));
});

test("T7: a host menu that opens on mousedown doesn't open too", async ({ page }) => {
  await openPage(page);
  await page.evaluate(() => {
    const events: string[] = [];
    Object.assign(window, { mouseEvents: events });
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "auxclick"]) {
      document.addEventListener(type, () => events.push(type), true);
    }
  });
  await openMenu(page);
  const events = () => page.evaluate(() => (window as unknown as { mouseEvents: [] }).mouseEvents);
  expect(await events()).toEqual([]);
  await page.keyboard.press("Escape");
  await page.locator("#total").click({ button: "right" });
  expect(await events()).toContain("mousedown");
});

test("section 12, criterion 6: the whole flow works by keyboard", async ({ page }) => {
  await openPage(page);
  await openMenu(page);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Bug report" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("menuitem", { name: "Note" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Suggestion" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.type(MESSAGE);
  await page.keyboard.press("Tab");
  await expect(button(page, "Submit")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Thank you");
  await expect(button(page, "Close")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
  expect((await seenBy(page)).keydown).toBe(1); // Only the Alt key of the first click.
});

test("WCAG: no accessibility problems in the menu, the form or an error", async ({ page }) => {
  await openPage(page, {
    endpoint: "/api/error",
    capture: { formValues: "all", formValuesScope: "form" },
  });
  const check = async () => {
    const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
    const results = await new AxeBuilder({ page })
      .include("wrongclick-ui")
      .withTags(tags)
      .analyze();
    expect(results.violations).toEqual([]);
  };
  await openMenu(page, "#save");
  await check();
  await page.getByRole("menuitem", { name: "Bug report" }).click();
  await check();
  await page.keyboard.type(MESSAGE);
  await button(page, "Submit").click();
  await expect(page.getByRole("alert")).not.toBeEmpty();
  await check();
});
