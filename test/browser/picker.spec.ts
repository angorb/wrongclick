import type { Frame, Page } from "@playwright/test";
import {
  centerOf,
  expect,
  idOfReportedElement,
  innermostFrame,
  openFixture,
  seenBy,
  sendReport,
  test,
} from "./helpers";

const startPicker = (page: Page) => page.evaluate(() => window.wrongclick.startPicker());

async function hover(page: Page, owner: Page | Frame, selector: string): Promise<void> {
  const { x, y } = await centerOf(owner, selector);
  await page.mouse.move(x, y, { steps: 3 });
}

async function click(page: Page, owner: Page | Frame, selector: string): Promise<void> {
  await hover(page, owner, selector);
  await page.mouse.down();
  await page.mouse.up();
}

/** Checks that the highlight is around the element. */
async function expectHighlightOn(page: Page, owner: Page | Frame, selector: string): Promise<void> {
  const target = await centerOf(owner, selector);
  await expect
    .poll(async () => {
      const box = await page.locator("wrongclick-ui .highlight").boundingBox();
      return (
        box !== null &&
        Math.abs(box.x + box.width / 2 - target.x) <= 1 &&
        Math.abs(box.y + box.height / 2 - target.y) <= 1
      );
    })
    .toBe(true);
}

test("T4 T5: a host button starts it, hovering highlights, and a click reports", async ({
  page,
  cspViolations,
}) => {
  await openFixture(page, "picker.html", { trigger: { mode: "picker" } });
  await page.locator("#report").click();
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
  await hover(page, page, "h1, #link");
  await expectHighlightOn(page, page, "#link");
  await hover(page, page, "#checkbox");
  await expectHighlightOn(page, page, "#checkbox");
  await click(page, page, "#link");

  const payload = await sendReport(page, page);
  expect(await idOfReportedElement(page, payload)).toBe("link");
  expect(page.url()).toContain("picker.html");
  expect(cspViolations).toEqual([]);
});

for (const selector of [
  "#link",
  "#checkbox",
  "#select",
  "#report",
  "#disabled",
  "#disabled-input",
]) {
  test(`T4: a click selects ${selector} without activating it`, async ({ page }) => {
    await openFixture(page, "picker.html");
    await startPicker(page);
    await click(page, page, selector);
    const payload = await sendReport(page, page);
    expect(`#${await idOfReportedElement(page, payload)}`).toBe(selector);
    await expect(page.locator("#checkbox")).not.toBeChecked();
    expect(page.url()).toContain("picker.html");
    // Only the picking click itself. If #report was activated, the picker would be on again.
    await hover(page, page, "#link");
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    expect((await seenBy(page)).click).toBe(0);
  });
}

test("T4: Esc cancels, and the page works normally again", async ({ page }) => {
  await openFixture(page, "picker.html");
  await startPicker(page);
  await hover(page, page, "#checkbox");
  await expect(page.locator("wrongclick-ui")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
  expect((await seenBy(page)).keydown).toBe(0);
  await click(page, page, "#checkbox");
  await expect(page.locator("#checkbox")).toBeChecked();
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
});

for (const name of ["dialog.html", "focus-trap.html"]) {
  test(`T4 I3: works while the host has a modal open: ${name}`, async ({ page }) => {
    await openFixture(page, name);
    await startPicker(page);
    await hover(page, page, "#save");
    await expectHighlightOn(page, page, "#save");
    // Only the browser's top layer is drawn above an open modal dialog.
    const overlay = page.locator("wrongclick-ui .overlay");
    expect(await overlay.evaluate((element) => element.matches(":popover-open"))).toBe(true);
    await click(page, page, "#save");
    expect((await sendReport(page, page)).element.attributes.id).toBe("save");
  });
}

for (const name of ["iframe-same.html", "iframe-nested.html", "iframe-cross.html"]) {
  test(`T4 F1 F3: picks an element inside a frame: ${name}`, async ({ page, cspViolations }) => {
    await openFixture(page, name);
    const frame = innermostFrame(page);
    await startPicker(page);
    await hover(page, frame, "#save");
    await expectHighlightOn(page, frame, "#save");
    await click(page, frame, "#save");
    const payload = await sendReport(page, page);
    expect(await idOfReportedElement(page, payload)).toBe("save");
    expect((await seenBy(frame)).click).toBe(0);
    expect(cspViolations).toEqual([]);
  });

  test(`T4 F1 F3: Esc cancels from inside a frame: ${name}`, async ({ page }) => {
    await openFixture(page, name);
    const frame = innermostFrame(page);
    await frame.locator("input[name=qty]").focus();
    await startPicker(page);
    await hover(page, frame, "#save");
    await expect(page.locator("wrongclick-ui")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    await click(page, frame, "#save");
    await expect.poll(async () => (await seenBy(frame)).click).toBe(1);
  });
}

for (const name of ["iframe-same.html", "iframe-cross.html"]) {
  test(`T4: the highlight follows the pointer into a frame and back: ${name}`, async ({ page }) => {
    await openFixture(page, name);
    await page.evaluate(() => {
      const button = document.createElement("button");
      button.id = "outside";
      button.textContent = "Outside";
      document.body.prepend(button);
    });
    const frame = innermostFrame(page);
    await startPicker(page);
    for (let round = 0; round < 2; round++) {
      await hover(page, page, "#outside");
      await expectHighlightOn(page, page, "#outside");
      await hover(page, frame, "#save");
      await expectHighlightOn(page, frame, "#save");
    }
  });
}

test("section 4.5 T4: a frame that isn't connected is picked as a whole", async ({ page }) => {
  await openFixture(page, "iframe-cross-unlisted.html");
  const frame = innermostFrame(page);
  await startPicker(page);
  await hover(page, frame, "#save");
  await expectHighlightOn(page, page, "iframe");
  // Leaving the frame and coming back must not leave the page covered.
  await page.mouse.move(5, 5, { steps: 3 });
  await hover(page, frame, "#save");
  await expectHighlightOn(page, page, "iframe");
  await click(page, frame, "#save");
  const payload = await sendReport(page, page);
  expect(payload).toMatchObject({ frame: null, element: { tag: "iframe" } });
  expect((await seenBy(frame)).click).toBe(0);
});

test("T4 F1: frames.sameOrigin false picks the frame as a whole", async ({ page }) => {
  await openFixture(page, "iframe-same.html", { frames: { sameOrigin: false } });
  await startPicker(page);
  await click(page, innermostFrame(page), "#save");
  expect((await sendReport(page, page)).element.tag).toBe("iframe");
});

test("T4 F3: works in a frame that connects while the picker is on", async ({ page }) => {
  await openFixture(page, "iframe-cross.html");
  // This instance has never heard from the frame, like a page that calls init() late.
  await page.evaluate(() => {
    window.wrongclick.destroy();
    window.wrongclick = Wrongclick.init({
      endpoint: "/api/feedback",
      frames: { allowedOrigins: ["http://widgets.test"] },
    });
    window.wrongclick.startPicker();
  });
  const frame = innermostFrame(page);
  await expect(async () => {
    const { x, y } = await centerOf(frame, "#save");
    await page.mouse.move(x + 1, y);
    await page.mouse.move(x, y);
    await expectHighlightOn(page, frame, "#save");
  }).toPass({ timeout: 8000 });
  await click(page, frame, "#save");
  expect((await sendReport(page, page)).element.attributes.id).toBe("save");
});

test("T4 F3: picking in one connected frame ends it in the others", async ({ page }) => {
  await openFixture(page, "iframe-cross.html");
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const first = document.querySelector("iframe") as HTMLIFrameElement;
        const second = first.cloneNode() as HTMLIFrameElement;
        second.style.left = "600px";
        second.addEventListener("load", resolve);
        first.after(second);
      }),
  );
  const [, first, second] = page.frames() as [Frame, Frame, Frame];
  await startPicker(page);
  await click(page, second, "#save");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await click(page, first, "#save");
  await expect.poll(async () => (await seenBy(first)).click).toBe(1);
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
});

test("T4 L1: picks an element in a frameset", async ({ page }) => {
  await openFixture(page, "frameset.html");
  const frame = page.frame("main") as Frame;
  await startPicker(page);
  await click(page, frame, "#save");
  expect(await idOfReportedElement(page, await sendReport(page, frame))).toBe("save");
});
