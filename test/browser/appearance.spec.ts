import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { defaultLabels, type Labels } from "../../src/ui/labels";
import { altRightClickOn, chooseTypeAndWrite, expect, openFixture, test } from "./helpers";

const openMenu = async (page: Page, selector = "#save") => {
  await altRightClickOn(page, page, selector);
  await expect(page.locator("wrongclick-ui [role=menu]")).toBeVisible();
};

/** The computed style of one part of the UI. */
function styleOf(page: Page, selector: string, property: string): Promise<string> {
  return page
    .locator(`wrongclick-ui ${selector}`)
    .first()
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
}

test("U9: every visible text can be replaced", async ({ page }) => {
  const labels = {} as Labels;
  for (const name of Object.keys(defaultLabels) as (keyof Labels)[])
    labels[name] = `[${name.toLowerCase()}]`;
  const seen = new Set<string>();
  /** Collects the labels in the UI and checks that no English is left. */
  const collect = async () => {
    const texts = await page.locator("wrongclick-ui dialog").evaluate((dialog) => {
      const attributes = [dialog, ...dialog.querySelectorAll("[aria-label]")];
      // biome-ignore lint/performance/useDomNodeTextContent: hidden text must not count.
      const text = (dialog as HTMLElement).innerText;
      const options = [...dialog.querySelectorAll("option")].map((option) => option.text);
      return [
        text,
        ...options,
        ...attributes.map((element) => element.getAttribute("aria-label") ?? ""),
      ];
    });
    for (const [, name] of texts.join(" ").matchAll(/\[(\w+)\]/g)) seen.add(name as string);
    for (const text of Object.values(defaultLabels)) {
      if (!/^[A-Z]/.test(text)) continue;
      expect(texts.join(" ")).not.toContain(text.replace(/\{.*$/, ""));
    }
  };
  const submit = page.locator("wrongclick-ui .primary:visible");

  const open = async (endpoint: string) => {
    await openFixture(page, "order.html", {
      endpoint,
      labels,
      timeoutMs: 700,
      types: [{ id: "x", label: "[type]" }],
      fields: [
        { id: "a", label: "[type]", type: "text" },
        {
          id: "b",
          label: "[type]",
          type: "select",
          required: true,
          options: [{ value: "v", label: "[type]" }],
        },
      ],
      capture: { formValues: "marked", formValuesScope: "form" },
    });
    await openMenu(page);
    await collect();
    await page.getByRole("menuitem").click();
    await page.locator("wrongclick-ui summary").click();
    await collect();
  };
  const alert = page.getByRole("alert");
  const answer = () => page.locator("wrongclick-ui select").selectOption("v");

  await open("/api/error");
  await submit.click();
  await expect(alert).toHaveText("[messagemissing]");
  await collect();
  await page.keyboard.type("x");
  await page.keyboard.press("Escape");
  await collect();
  await submit.click();
  await submit.click();
  await expect(alert).toHaveText("[fieldmissing]");
  await collect();
  await answer();
  await submit.click();
  await expect(alert).toHaveText("[errorstatus]");
  await collect();

  for (const [endpoint, label] of [
    ["/api/redirect", "[errorredirect]"],
    ["/api/slow", "[errortimeout]"],
    ["http://nowhere.invalid/", "[errornetwork]"],
  ] as const) {
    await open(endpoint);
    await page.keyboard.press("Shift+Tab");
    await page.locator("wrongclick-ui textarea").fill("x");
    await answer();
    await submit.click();
    if (label === "[errortimeout]") {
      await expect(page.getByRole("status")).toHaveText("[sending]");
      await collect();
    }
    await expect(alert).toHaveText(label);
    await collect();
  }

  await open("/api/feedback");
  await page.locator("wrongclick-ui textarea").fill("x");
  await answer();
  await submit.click();
  await expect(page.getByRole("status")).toHaveText("[success]");
  await collect();

  // sending.spec.ts checks these two, which need callbacks.
  const elsewhere = ["notsent", "errorother"];
  expect([...seen, ...elsewhere].filter((name) => name !== "type").sort()).toEqual(
    // An unchecked box is not in this form.
    Object.keys(defaultLabels)
      .filter((name) => name !== "notChecked")
      .map((name) => name.toLowerCase())
      .sort(),
  );
});

for (const [theme, system, scheme] of [
  ["auto", "light", "light"],
  ["auto", "dark", "dark"],
  ["light", "dark", "light"],
  ["dark", "light", "dark"],
] as const) {
  test(`section 7 theme: "${theme}" on a ${system} system is ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: system });
    await openFixture(page, "order.html", {
      theme,
      endpoint: "/api/error",
      capture: { formValues: "marked", formValuesScope: "form" },
    });
    await openMenu(page);
    const expected = scheme === "dark" ? "rgb(31, 35, 40)" : "rgb(255, 255, 255)";
    expect(await styleOf(page, ".panel", "background-color")).toBe(expected);

    // WCAG 2.2 AA, including contrast, in every state.
    const expectAccessible = async () => {
      const axe = new AxeBuilder({ page }).include("wrongclick-ui");
      const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
      const { violations } = await axe.withTags(tags).analyze();
      expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
    };
    await expectAccessible();
    await chooseTypeAndWrite(page, page);
    await page.locator("wrongclick-ui summary").click();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("alert")).toContainText("500");
    await expectAccessible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expectAccessible();
  });
}

test("I5: custom properties on :root change colors, font and radius", async ({ page }) => {
  await openFixture(page, "plain.html");
  await page.evaluate(() => {
    const { style } = document.documentElement;
    style.setProperty("--wrongclick-background", "rgb(1, 2, 3)");
    style.setProperty("--wrongclick-text", "rgb(250, 251, 252)");
    style.setProperty("--wrongclick-accent", "rgb(9, 99, 9)");
    style.setProperty("--wrongclick-font", "monospace");
    style.setProperty("--wrongclick-radius", "0px");
  });
  await openMenu(page);
  expect(await styleOf(page, ".panel", "background-color")).toBe("rgb(1, 2, 3)");
  expect(await styleOf(page, ".panel", "color")).toBe("rgb(250, 251, 252)");
  expect(await styleOf(page, ".panel", "font-family")).toBe("monospace");
  expect(await styleOf(page, ".panel", "border-top-left-radius")).toBe("0px");
  expect(await styleOf(page, ".highlight", "outline-color")).toBe("rgb(9, 99, 9)");
});

test("I6: the main parts can be styled with ::part()", async ({ page }) => {
  await openFixture(page, "plain.html");
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    const parts = ["panel", "highlight", "menu", "menuitem", "form", "heading"];
    parts.push("message", "button", "primary-button", "error", "status");
    sheet.replaceSync(
      parts.map((part) => `wrongclick-ui::part(${part}) { --seen-${part}: yes }`).join("\n"),
    );
    document.adoptedStyleSheets = [sheet];
  });
  await openMenu(page);
  const isStyled = (selector: string, part: string) => styleOf(page, selector, `--seen-${part}`);
  expect(await isStyled(".panel", "panel")).toBe("yes");
  expect(await isStyled(".highlight", "highlight")).toBe("yes");
  expect(await isStyled("[role=menu]", "menu")).toBe("yes");
  expect(await isStyled("[role=menuitem]", "menuitem")).toBe("yes");
  await chooseTypeAndWrite(page, page);
  expect(await isStyled(".form", "form")).toBe("yes");
  expect(await isStyled("h2", "heading")).toBe("yes");
  expect(await isStyled("textarea", "message")).toBe("yes");
  expect(await isStyled(".primary", "primary-button")).toBe("yes");
  expect(await isStyled(".primary", "button")).toBe("yes");
  expect(await isStyled("[role=alert]", "error")).toBe("yes");
  expect(await isStyled("[role=status]", "status")).toBe("yes");
});

test("I1: hostile page styles don't change the UI", async ({ page }) => {
  /** Size and computed style of everything in the panel, in the menu and in the form. */
  const describeUi = () =>
    page.locator("wrongclick-ui .panel").evaluate((panel) =>
      [panel, ...panel.querySelectorAll("*")].map((element) => {
        const { width, height } = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const names = ["color", "background-color", "font", "letter-spacing", "margin", "float"];
        // Not the text direction: a right-to-left page needs a right-to-left form.
        names.push("text-transform", "position", "opacity");
        return [
          element.localName,
          Math.round(width),
          Math.round(height),
          ...names.map((name) => style.getPropertyValue(name)),
        ];
      }),
    );
  const results = [];
  for (const name of ["plain.html", "hostile.html"]) {
    await openFixture(page, name);
    await openMenu(page);
    const menu = await describeUi();
    await page.getByRole("menuitem", { name: "Bug report" }).click();
    results.push([menu, await describeUi()]);
    // The host element can't be made transparent either.
    expect(
      await page.locator("wrongclick-ui").evaluate((host) => {
        const { opacity, transform } = getComputedStyle(host);
        return [opacity, transform];
      }),
    ).toEqual(["1", "none"]);
  }
  expect(results[1]).toEqual(results[0]);
});

test("WCAG: nothing in the UI is animated", async ({ page }) => {
  await openFixture(page, "plain.html");
  await openMenu(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});
