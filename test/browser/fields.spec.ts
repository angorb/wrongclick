import AxeBuilder from "@axe-core/playwright";
import type { Frame, Page } from "@playwright/test";
import type { InitOptions, WrongclickPayload } from "../../src/index";
import { altRightClickOn, expect, fixture, openFixture, test } from "./helpers";

const SEVERITY = {
  id: "severity",
  label: "Severity",
  type: "select" as const,
  required: true,
  options: [
    { value: "low", label: "Annoying" },
    { value: "high", label: "I can't work" },
  ],
};
const OPTIONS: Partial<InitOptions> = {
  fields: [
    { id: "phone", label: "Phone", type: "text" },
    { id: "consent", label: "You may call me", type: "checkbox" },
  ],
  types: [
    {
      id: "bug",
      label: "Bug report",
      fields: [SEVERITY, { id: "steps", label: "Steps", type: "textarea" }],
    },
    { id: "note", label: "Note" },
  ],
};

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openForm(page: Page, type: string, options = OPTIONS): Promise<void> {
  await openFixture(page, "plain.html", options);
  await altRightClickOn(page, page, "#save");
  await page.getByRole("menuitem", { name: type }).click();
}

/** Submits and returns what was sent. */
async function submit(page: Page, name = "Submit"): Promise<WrongclickPayload> {
  const sent = page.waitForRequest("**/api/*");
  await button(page, name).click();
  return (await sent).postDataJSON();
}

test("U10: sends global fields and the fields of the chosen type", async ({
  page,
  cspViolations,
}) => {
  await openForm(page, "Bug report");
  await page.keyboard.type("Broken");
  await page.getByLabel("Phone").fill("123");
  await page.getByLabel("You may call me").check();
  await page.getByLabel("Severity").selectOption({ label: "I can't work" });
  await page.getByLabel("Steps").fill("One\nTwo");
  expect((await submit(page)).fields).toEqual({
    phone: "123",
    consent: true,
    severity: "high",
    steps: "One\nTwo",
  });
  await expect(page.getByRole("status")).toContainText("Thank you");
  expect(cspViolations).toEqual([]);
});

test("U10: a type without its own fields only has the global ones, also when empty", async ({
  page,
}) => {
  await openForm(page, "Note");
  await expect(page.getByLabel("Severity")).toHaveCount(0);
  await page.keyboard.type("Hello");
  expect((await submit(page)).fields).toEqual({ phone: "", consent: false });
});

const REQUIRED: [string, (page: Page) => Promise<unknown>][] = [
  ["text", (page) => page.getByLabel("Extra").fill("x")],
  ["textarea", (page) => page.getByLabel("Extra").fill("x")],
  ["select", (page) => page.getByLabel("Extra").selectOption("low")],
  ["checkbox", (page) => page.getByLabel("Extra").check()],
];
for (const [type, answer] of REQUIRED) {
  test(`U10: a required ${type} must be answered`, async ({ page }) => {
    const options = type === "select" ? { options: SEVERITY.options } : {};
    const field = { id: "extra", label: "Extra", type: type as "text", required: true, ...options };
    await openForm(page, "Bug report", { fields: [field] });
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.keyboard.type("Broken");
    await button(page, "Submit").click();
    await expect(page.getByRole("alert")).toContainText("Extra");
    await expect(page.getByLabel("Extra")).toBeFocused();
    await expect(page.getByLabel("Extra")).toHaveAttribute("aria-invalid", "true");
    expect(requests).toEqual([]);

    await answer(page);
    await submit(page);
    await expect(page.getByRole("status")).toContainText("Thank you");
  });
}

test("U10: only fields that may stay empty are marked optional", async ({ page }) => {
  await openForm(page, "Bug report");
  await expect(page.locator("wrongclick-ui label")).toHaveText([
    "Message",
    "Phone (optional)",
    "You may call me",
    "Severity",
    "Steps (optional)",
  ]);
});

test("U6 U10: answers survive a failure and can be changed before the retry", async ({ page }) => {
  await openForm(page, "Bug report", { ...OPTIONS, endpoint: "/api/error" });
  await page.keyboard.type("Broken");
  await page.getByLabel("Phone").fill("123");
  await page.getByLabel("Severity").selectOption("low");
  await submit(page);
  await expect(page.getByRole("alert")).toContainText("500");
  await expect(page.getByLabel("Phone")).toHaveValue("123");
  await page.getByLabel("Severity").selectOption("high");
  expect((await submit(page, "Try again")).fields).toMatchObject({
    phone: "123",
    severity: "high",
  });
});

test("U5 U10: fields can't be changed while sending", async ({ page }) => {
  await openForm(page, "Note", { ...OPTIONS, endpoint: "/api/slow" });
  await page.keyboard.type("Broken");
  await submit(page);
  await expect(page.getByLabel("Phone")).toBeDisabled();
  await expect(page.getByLabel("You may call me")).toBeDisabled();
});

test("U7 U10: text in an extra field also counts as text", async ({ page }) => {
  await openForm(page, "Note");
  await page.getByLabel("Phone").fill("123");
  await page.keyboard.press("Escape");
  await expect(button(page, "Keep writing")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Phone")).toHaveValue("123");
});

test("L1 U10: answers survive when the frame that shows the form reloads", async ({ page }) => {
  const query = encodeURIComponent(JSON.stringify(OPTIONS));
  await page.goto(`${fixture("frameset.html")}?options=${query}`);
  const frame = page.frame("main") as Frame;
  await altRightClickOn(page, frame, "#save");
  await frame.getByRole("menuitem", { name: "Bug report" }).click();
  await page.keyboard.type("Broken");
  await frame.getByLabel("Phone").fill("123");
  await frame.getByLabel("You may call me").check();
  await frame.getByLabel("Severity").selectOption("high");
  await frame.evaluate(() => location.reload());
  await expect(frame.getByLabel("Phone")).toHaveValue("123");
  await expect(frame.getByLabel("You may call me")).toBeChecked();
  await expect(frame.getByLabel("Severity")).toHaveValue("high");
});

test("WCAG U10: no accessibility problems, and everything works by keyboard", async ({ page }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await openForm(page, "Bug report");
    const axe = new AxeBuilder({ page }).include("wrongclick-ui");
    const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
    const { violations } = await axe.withTags(tags).analyze();
    expect(violations.map(({ id }) => id)).toEqual([]);
  }
  await page.keyboard.type("Broken");
  await page.keyboard.press("Tab");
  await page.keyboard.type("123");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await page.keyboard.type("I can");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Steps");
  await page.keyboard.press("Tab");
  const sent = page.waitForRequest("**/api/feedback");
  await page.keyboard.press("Enter");
  expect((await sent).postDataJSON().fields).toEqual({
    phone: "123",
    consent: true,
    severity: "high",
    steps: "Steps",
  });
});
