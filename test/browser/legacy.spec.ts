import { readFile } from "node:fs/promises";
import type { WrongclickPayload } from "../../src/index";
import { altRightClickOn, centerOf, expect, fixture, sendReport, test } from "./helpers";

const LIBRARIES = ["", "prototype-1.6.0.3", "mootools-1.2.5", "require-2.3.7,jquery-1.4.4"];

for (const libraries of LIBRARIES) {
  test(`L2 L3 L4 L5 L6 L10: works on a legacy page with ${libraries || "no library"}`, async ({
    page,
    pageErrors,
  }) => {
    // Which errors and globals the page has without us.
    await page.route("**/wrongclick.min.js", (route) => route.fulfill({ body: "" }));
    await page.route("**/fixtures/init.js", (route) => route.fulfill({ body: "" }));
    const options = JSON.stringify({
      capture: { formValues: "all", formValuesScope: "form" },
      context: { roles: ["admin", "sales"] },
    });
    const address = `${fixture("legacy.html")}?libraries=${libraries}&options=${options}`;
    await page.goto(address);
    const globalsWithout = await page.evaluate(() => Object.getOwnPropertyNames(window));
    const errorsWithout = pageErrors.splice(0);

    await page.unroute("**/wrongclick.min.js");
    await page.unroute("**/fixtures/init.js");
    await page.goto(address);
    const globals = await page.evaluate(() => Object.getOwnPropertyNames(window));
    const added = globals.filter((name) => !globalsWithout.includes(name));
    // The second one is where init.js of the fixture keeps the instance.
    expect(added.sort()).toEqual(["Wrongclick", "wrongclick"]);

    // The page is as old-fashioned as it claims to be.
    expect(
      await page.evaluate(() => [
        document.compatMode,
        isSecureContext,
        "randomUUID" in crypto,
        (document.forms[0] as HTMLFormElement).id === "",
        typeof (Array.prototype as { toJSON?: unknown }).toJSON,
      ]),
    ).toEqual([
      "BackCompat",
      false,
      false,
      false,
      libraries.startsWith("prototype") ? "function" : "undefined",
    ]);

    await altRightClickOn(page, page, ".total");
    const payload = await sendReport(page, page);
    expect(payload.reportId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-/);
    expect(payload.element).toMatchObject({
      tag: "b",
      text: "Second",
      attributes: { class: "total" },
      shadowPath: null,
    } satisfies Partial<WrongclickPayload["element"]>);
    const { selector, shortSelector } = payload.element;
    for (const candidate of [selector, shortSelector]) {
      const found = await page.evaluate(
        (query) => [...document.querySelectorAll(query)].map((element) => element.className),
        candidate,
      );
      expect(found).toEqual(["total"]);
    }

    // The form itself, whose properties are hidden by its own controls.
    await page.evaluate(() => window.wrongclick.openFor(document.forms[0] as Element));
    const second = await sendReport(page, page);
    expect(second.element).toMatchObject({ tag: "form", attributes: { name: "body" } });
    expect(second.element.selector).toBe("html > body > form");
    // Lists are what old versions of Prototype.js turn into text.
    expect(second.element.formValues).toMatchObject([
      { name: "id", value: "7" },
      { name: "name", value: "8" },
      { name: "ownerDocument", value: "9" },
    ]);
    expect(second.context).toEqual({ roles: ["admin", "sales"] });
    expect(pageErrors).toEqual(errorsWithout);
  });
}

test("L6: the page's own block on right-click still works without the modifier", async ({
  page,
}) => {
  await page.goto(fixture("legacy.html"));
  const { x, y } = await centerOf(page, ".total");
  await page.mouse.click(x, y, { button: "right" });
  await expect
    .poll(() => page.evaluate(() => window.seen.contextmenu))
    .toEqual([{ prevented: true }]);
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
});

test("L9: works on a page in Windows-1252, and sends UTF-8", async ({ page }) => {
  await page.goto(fixture("legacy.windows-1252.html"));
  expect(await page.evaluate(() => document.characterSet)).toBe("windows-1252");
  await altRightClickOn(page, page, "#save");
  await page.getByRole("menuitem", { name: "Note" }).click();
  await page.keyboard.insertText("Preis: 5 \u20ac f\u00fcr \u65e5\u672c \ud83d\ude00");
  const sent = page.waitForRequest("**/api/feedback");
  await page.getByRole("button", { name: "Submit" }).click();
  const payload = JSON.parse((await sent).postDataBuffer()?.toString("utf8") ?? "");
  expect(payload).toMatchObject({
    message: "Preis: 5 \u20ac f\u00fcr \u65e5\u672c \ud83d\ude00",
    page: { title: "Bestellung f\u00fcr Z\u00fcrich" },
    element: { text: "\u00c4ndern \u20ac 5" },
  });
});

test("L9: the script-tag build contains only ASCII", async () => {
  const file = new URL("../../dist/wrongclick.min.js", import.meta.url);
  const bytes = await readFile(file);
  expect(bytes.findIndex((byte) => byte > 127)).toBe(-1);
});
