import type { Page } from "@playwright/test";
import {
  altRightClickOn,
  centerOf,
  chooseTypeAndWrite,
  expect,
  fixture,
  innermostFrame,
  openFixture,
  rightClickOn,
  seenBy,
  sendReport,
  test,
} from "./helpers";

type Key = "Alt" | "Control" | "Shift";

async function rightClickWith(page: Page, key: Key, selector = "#save"): Promise<void> {
  await page.keyboard.down(key);
  await rightClickOn(page, page, selector);
  await page.keyboard.up(key);
}

/** Checks that the page got `count` untouched right-clicks and that we showed nothing. */
async function expectNativeMenus(page: Page, count: number): Promise<void> {
  await expect
    .poll(async () => (await seenBy(page)).contextmenu)
    .toEqual(Array(count).fill({ prevented: false }));
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
}

test("T3: in always mode a right-click opens the menu, and the modifier gives the native one", async ({
  page,
}) => {
  await openFixture(page, "plain.html", { trigger: { mode: "always" } });
  await rightClickWith(page, "Alt");
  await expectNativeMenus(page, 1);

  await rightClickOn(page, page, "#save");
  await expect(page.getByRole("menu")).toBeVisible();
  expect((await seenBy(page)).contextmenu).toHaveLength(1);
  expect((await sendReport(page, page)).element.attributes.id).toBe("save");
});

test("T3: in always mode a right-click in our own form gives the native menu", async ({ page }) => {
  await openFixture(page, "plain.html", { trigger: { mode: "always" } });
  await rightClickOn(page, page, "#save");
  await chooseTypeAndWrite(page, page);
  // The page itself doesn't see it (I4), so look from inside the shadow root.
  await page.locator("wrongclick-ui #message").evaluate((message) => {
    message.addEventListener("contextmenu", (event) => {
      setTimeout(() => message.setAttribute("data-prevented", String(event.defaultPrevented)));
    });
  });
  await page.getByRole("textbox", { name: "Message" }).click({ button: "right" });
  await expect(page.locator("wrongclick-ui #message")).toHaveAttribute("data-prevented", "false");
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("Total is wrong");
});

test("T4: in picker mode every right-click is left alone", async ({ page }) => {
  await openFixture(page, "plain.html", { trigger: { mode: "picker" } });
  await rightClickOn(page, page, "#save");
  await rightClickWith(page, "Alt");
  await expectNativeMenus(page, 2);
});

test("T6: the ctrl modifier replaces alt", async ({ page }) => {
  await openFixture(page, "plain.html", { trigger: { modifier: "ctrl" } });
  await rightClickWith(page, "Alt");
  await expectNativeMenus(page, 1);
  await rightClickWith(page, "Control");
  await expect(page.getByRole("menu")).toBeVisible();
});

test("T6: the shift modifier replaces alt", async ({ page, browserName }) => {
  await openFixture(page, "plain.html", { trigger: { modifier: "shift" } });
  await rightClickWith(page, "Shift");
  // Firefox keeps Shift + right-click for itself and tells the page nothing (section 9).
  if (browserName === "firefox") await expectNativeMenus(page, 0);
  else await expect(page.getByRole("menu")).toBeVisible();
});

test("T8: shouldTrigger can leave parts of the page alone, also in frames", async ({ page }) => {
  await openFixture(page, "iframe-same.html");
  await page.evaluate(() => {
    window.wrongclick = Wrongclick.init({
      endpoint: "/api/feedback",
      shouldTrigger: (event, element) => event.altKey && element.id !== "save",
    });
  });
  const frame = innermostFrame(page);
  await altRightClickOn(page, frame, "#save");
  await expect.poll(async () => (await seenBy(frame)).contextmenu).toEqual([{ prevented: false }]);
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);

  await altRightClickOn(page, frame, "input[name=qty]");
  await expect(page.getByRole("menu")).toBeVisible();
});

test("T8: an error in shouldTrigger leaves the right-click alone", async ({ page, pageErrors }) => {
  await openFixture(page, "plain.html");
  await page.evaluate(() => {
    window.wrongclick = Wrongclick.init({
      endpoint: "/api/feedback",
      shouldTrigger: () => {
        throw new Error("Host bug");
      },
    });
  });
  await rightClickWith(page, "Alt");
  await expectNativeMenus(page, 1);
  expect(pageErrors).toEqual([]);
});

test("T8 F3: a connected frame has its own shouldTrigger", async ({ page }) => {
  await openFixture(page, "iframe-cross.html");
  const frame = innermostFrame(page);
  await frame.evaluate(() => {
    window.connection.destroy();
    window.connection = Wrongclick.connectFrame({
      parentOrigin: "http://erp.test",
      shouldTrigger: (_event, element) => element.id !== "save",
    });
  });
  await altRightClickOn(page, frame, "input[name=qty]");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await altRightClickOn(page, frame, "#save");
  await expect.poll(async () => (await seenBy(frame)).contextmenu).toEqual([{ prevented: false }]);
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
});

for (const name of ["iframe-same.html", "iframe-nested.html", "iframe-cross.html"]) {
  test(`T3 F1 F3: always mode also works in frames: ${name}`, async ({ page }) => {
    await openFixture(page, name, { trigger: { mode: "always" } });
    const frame = innermostFrame(page);
    await page.keyboard.down("Alt");
    await rightClickOn(page, frame, "#save");
    await page.keyboard.up("Alt");
    await expect
      .poll(async () => (await seenBy(frame)).contextmenu)
      .toEqual([{ prevented: false }]);
    await rightClickOn(page, frame, "#save");
    expect((await sendReport(page, page)).element.attributes.id).toBe("save");
  });
}

test.describe("section 7 instance methods", () => {
  for (const mode of ["modifier", "always", "picker"] as const) {
    test(`T5: openFor() works in ${mode} mode and gives the focus back`, async ({ page }) => {
      await openFixture(page, "order.html", { trigger: { mode } });
      await page.locator("#save").focus();
      await page.evaluate(() => {
        window.wrongclick.openFor(document.querySelector("#total") as Element);
      });
      const menu = await page.locator("wrongclick-ui .panel").boundingBox();
      const element = await page.locator("#total").boundingBox();
      expect(Math.abs((menu?.y ?? 0) - (element?.y ?? 0) - (element?.height ?? 0))).toBeLessThan(2);
      expect((await sendReport(page, page)).element.attributes.id).toBe("total");
      await expect(page.locator("#save")).toBeFocused();
    });
  }

  test("T5 F1: openFor() works for an element in a frame", async ({ page }) => {
    await openFixture(page, "iframe-same.html");
    await page.evaluate(() => {
      const frame = document.querySelector("iframe") as HTMLIFrameElement;
      window.wrongclick.openFor(frame.contentDocument?.querySelector("#save") as Element);
    });
    expect((await sendReport(page, page)).frame?.path).toHaveLength(1);
  });

  test("T5: openFor() only warns when it doesn't get an element of the page", async ({
    page,
    pageErrors,
  }) => {
    await openFixture(page, "plain.html");
    const warnings: string[] = [];
    page.on("console", (message) => warnings.push(message.text()));
    await page.evaluate(() => {
      const bad = [null, "#save", {}, document, document.createElement("p")] as never[];
      for (const value of bad) window.wrongclick.openFor(value);
    });
    await expect.poll(() => warnings.filter((text) => text.includes("openFor()"))).toHaveLength(5);
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test("U7: openFor() and startPicker() don't discard the text", async ({ page }) => {
    await openFixture(page, "plain.html");
    await altRightClickOn(page, page, "#save");
    await chooseTypeAndWrite(page, page);
    await page.evaluate(() => {
      window.wrongclick.openFor(document.querySelector("h1") as Element);
      window.wrongclick.startPicker();
    });
    await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("Total is wrong");
    await expect(page.locator("wrongclick-ui")).toHaveCount(1);
  });

  test("disable() leaves every right-click alone until enable()", async ({ page }) => {
    await openFixture(page, "plain.html");
    await page.evaluate(() => {
      window.wrongclick.disable();
      window.wrongclick.openFor(document.querySelector("#save") as Element);
      window.wrongclick.startPicker();
    });
    await rightClickWith(page, "Alt");
    await expectNativeMenus(page, 1);
    await page.evaluate(() => window.wrongclick.enable());
    await rightClickWith(page, "Alt");
    await expect(page.getByRole("menu")).toBeVisible();
  });

  test("F7: disable() and enable() also reach a connected frame", async ({ page }) => {
    await openFixture(page, "iframe-cross.html");
    const frame = innermostFrame(page);
    await altRightClickOn(page, frame, "#save");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.evaluate(() => window.wrongclick.disable());
    await altRightClickOn(page, frame, "#save");
    await expect
      .poll(async () => (await seenBy(frame)).contextmenu)
      .toEqual([{ prevented: false }]);
    await page.evaluate(() => window.wrongclick.enable());
    await altRightClickOn(page, frame, "#save");
    await expect(page.getByRole("menu")).toBeVisible();
  });

  test("init() twice warns and replaces the first instance", async ({ page }) => {
    await openFixture(page, "plain.html");
    const warnings: string[] = [];
    page.on("console", (message) => warnings.push(message.text()));
    await page.evaluate(() => {
      const first = window.wrongclick;
      window.wrongclick = Wrongclick.init({
        endpoint: "/api/feedback",
        types: [{ id: "second", label: "Second" }],
      });
      // The page may still hold the old instance. It must not do anything anymore.
      first.openFor(document.querySelector("#save") as Element);
      first.startPicker();
      first.enable();
      first.destroy();
    });
    await expect.poll(() => warnings.join()).toContain("init() was called again");
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    await rightClickWith(page, "Alt");
    await expect(page.getByRole("menuitem")).toHaveText(["Second"]);
    await expect(page.locator("wrongclick-ui")).toHaveCount(1);
  });

  test("an invalid second init() keeps the first instance working", async ({ page }) => {
    await openFixture(page, "plain.html");
    const error = await page.evaluate(() => {
      try {
        Wrongclick.init({});
        return "";
      } catch (problem) {
        return String(problem);
      }
    });
    expect(error).toContain("endpoint must be");
    await rightClickWith(page, "Alt");
    await expect(page.getByRole("menu")).toBeVisible();
  });

  test("destroy() while the form and the picker are open leaves nothing behind", async ({
    page,
  }) => {
    await openFixture(page, "plain.html");
    await rightClickWith(page, "Alt");
    await page.evaluate(() => window.wrongclick.destroy());
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);

    await page.goto(fixture("plain.html"));
    await page.evaluate(() => window.wrongclick.startPicker());
    const { x, y } = await centerOf(page, "#save");
    await page.mouse.move(x, y);
    await expect(page.locator("wrongclick-ui")).toHaveCount(1);
    await page.evaluate(() => window.wrongclick.destroy());
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    await page.mouse.click(x, y);
    await expect.poll(async () => (await seenBy(page)).click).toBe(1);
  });
});

test("section 7: the package can be imported on a server", async () => {
  // Playwright runs this file in Node, where window and document don't exist.
  expect(typeof document).toBe("undefined");
  const address = new URL("../../dist/wrongclick.js", import.meta.url).href;
  const module = await import(address);
  expect(Object.keys(module).sort()).toEqual(["connectFrame", "init"]);
});
