import {
  altRightClick,
  centerOf,
  chooseTypeAndWrite,
  expect,
  expectMenuAt,
  fixture,
  innermostFrame,
  seenBy,
  test,
} from "./helpers";

// Every fixture is served with a strict Content Security Policy: no inline styles or scripts.

test("I2: the CSP check notices a violation", async ({ page, cspViolations }) => {
  await page.goto(fixture("plain.html"));
  await page.evaluate(() => document.body.setAttribute("style", "color: red"));
  await expect.poll(() => cspViolations.join()).toContain("style-src");
});

for (const name of ["plain.html", "dialog.html", "focus-trap.html"]) {
  test(`I1 I2 I3 T2: the menu opens and accepts typing on ${name}`, async ({
    page,
    cspViolations,
  }) => {
    await page.goto(fixture(name));
    const { x, y } = await centerOf(page, "#save");
    await altRightClick(page, x, y);
    await expectMenuAt(page, x, y);
    await chooseTypeAndWrite(page, page);
    expect(cspViolations).toEqual([]);
  });
}

test("I3: Tab moves through the menu although the host's focus trap cancels it", async ({
  page,
}) => {
  await page.goto(fixture("focus-trap.html"));
  const { x, y } = await centerOf(page, "#save");
  await altRightClick(page, x, y);
  await expect(page.getByRole("menu")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("menuitem", { name: "Bug report" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("menuitem", { name: "Suggestion" })).toBeFocused();
});

test("I3: Esc closes the menu but not the host's native dialog", async ({ page }) => {
  await page.goto(fixture("dialog.html"));
  await page.locator("#save").focus();
  const { x, y } = await centerOf(page, "#save");
  await altRightClick(page, x, y);
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.locator("#save")).toBeVisible();
  await expect(page.locator("#save")).toBeFocused();
});

test("I4 T7: the host sees neither the right-click nor typing in our UI", async ({ page }) => {
  await page.goto(fixture("plain.html"));
  const { x, y } = await centerOf(page, "#save");
  await altRightClick(page, x, y);
  const before = await seenBy(page);
  expect(before.contextmenu).toEqual([]);
  await chooseTypeAndWrite(page, page);
  const after = await seenBy(page);
  expect(after).toEqual(before);
});

test("T2 T7: a plain right-click passes through unchanged", async ({ page }) => {
  await page.goto(fixture("plain.html"));
  await page.locator("#save").click({ button: "right" });
  expect((await seenBy(page)).contextmenu).toEqual([{ prevented: false }]);
  await expect(page.getByRole("menu")).toHaveCount(0);
});

for (const name of [
  "iframe-same.html",
  "iframe-scaled.html",
  "iframe-nested.html",
  "iframe-cross.html",
]) {
  test(`F1 F2 F3: a right-click in the frame opens the menu in the top page: ${name}`, async ({
    page,
    cspViolations,
  }) => {
    await page.goto(fixture(name));
    // The iframe starts at (80, 60). This point is inside the innermost frame in every fixture.
    const x = 220;
    const y = 180;
    const clicked = innermostFrame(page);
    await clicked.evaluate(() => {
      window.addEventListener("pointermove", () => {
        document.title = "pointer was here";
      });
    });
    await altRightClick(page, x, y);
    await expectMenuAt(page, x, y);
    expect(await clicked.title()).toBe("pointer was here");
    await chooseTypeAndWrite(page, page);
    expect(cspViolations).toEqual([]);
  });
}

test("F4 F7: a frame whose origin is not on the list keeps its native menu", async ({ page }) => {
  await page.goto(fixture("iframe-cross-unlisted.html"));
  await altRightClick(page, 220, 180);
  await expect
    .poll(async () => (await seenBy(innermostFrame(page))).contextmenu)
    .toEqual([{ prevented: false }]);
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("F7: a connected frame leaves right-click alone after the parent is destroyed", async ({
  page,
}) => {
  await page.goto(fixture("iframe-cross.html"));
  await altRightClick(page, 220, 180);
  await expect(page.getByRole("menu")).toBeVisible();
  await page.evaluate(() => window.wrongclick.destroy());
  await altRightClick(page, 220, 180);
  await expect
    .poll(async () => (await seenBy(innermostFrame(page))).contextmenu)
    .toEqual([{ prevented: false }]);
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("L8: right-click works after a frame is rewritten with document.write()", async ({ page }) => {
  await page.goto(fixture("iframe-same.html"));
  // The pointer is already inside, so entering the frame can't be what reattaches us.
  await page.mouse.move(220, 180);
  await page.evaluate(() => {
    const doc = document.querySelector("iframe")?.contentDocument;
    doc?.open();
    doc?.write("<!doctype html><p>Rewritten, and the document is never closed</p>");
  });
  await altRightClick(page, 220, 180);
  await expectMenuAt(page, 220, 180);
});

test("L1 L2: a right-click in a frameset opens the menu in the clicked frame", async ({
  page,
  cspViolations,
}) => {
  await page.goto(fixture("frameset.html"));
  const main = page.frame("main");
  const nav = page.frame("nav");
  if (!main || !nav) throw new Error("The frameset has no frames");
  await altRightClick(page, 500, 200);
  await expectMenuAt(main, 500, 200);
  await expect(nav.getByRole("menu")).toHaveCount(0);
  await chooseTypeAndWrite(page, main);
  expect(cspViolations).toEqual([]);
});

test("L1 U7: a right-click in another frame doesn't discard the text", async ({ page }) => {
  await page.goto(fixture("frameset.html"));
  const main = page.frame("main");
  const nav = page.frame("nav");
  if (!main || !nav) throw new Error("The frameset has no frames");
  await altRightClick(page, 500, 200);
  await chooseTypeAndWrite(page, main);
  await altRightClick(page, 100, 200);
  await expect(nav.getByRole("menu")).toHaveCount(0);
  await expect(main.getByRole("textbox", { name: "Message" })).toHaveValue("Total is wrong");
});
