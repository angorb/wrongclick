import type { Frame, Page } from "@playwright/test";
import type { ConnectFrameOptions, InitOptions } from "../../src/index";
import {
  altRightClickOn,
  centerOf,
  expect,
  fixture,
  idOfReportedElement,
  openFixture,
  rightClickOn,
  seenBy,
  sendReport,
  test,
} from "./helpers";

/** Each page is in a frame of the one before it, and all of them have another origin. */
const ORIGINS = [
  "http://erp.test",
  "http://widgets.test",
  "http://other.test",
  "http://a.corp.test",
];

/** Adds an iframe with a page that calls connectFrame(), and waits until it has loaded. */
async function addConnected(
  owner: Page | Frame,
  level: number,
  options: Partial<ConnectFrameOptions> = {},
): Promise<Frame> {
  const next = ORIGINS[level + 1];
  const query = encodeURIComponent(
    JSON.stringify({
      parentOrigin: ORIGINS[level - 1],
      allowedOrigins: next ? [next] : [],
      ...options,
    }),
  );
  const handle = await owner.evaluateHandle(
    ([src, height]) =>
      new Promise<HTMLIFrameElement>((resolve) => {
        const frame = document.createElement("iframe");
        frame.addEventListener("load", () => resolve(frame), { once: true });
        frame.src = src;
        frame.width = "500";
        frame.height = height;
        document.body.prepend(frame);
      }),
    [
      `${ORIGINS[level]}${fixture("child-connected.html")}?options=${query}`,
      // Smaller inside, so the button below it stays visible.
      String(480 - 110 * level),
    ] as const,
  );
  return (await handle.contentFrame()) as Frame;
}

/** The top page with a frame that has another frame inside it. */
async function openNested(
  page: Page,
  options: Partial<InitOptions> = {},
): Promise<{ middle: Frame; inner: Frame }> {
  await openFixture(page, "plain.html", options);
  const middle = await addConnected(page, 1);
  const inner = await addConnected(middle, 2);
  return { middle, inner };
}

async function expectNativeMenu(page: Page, frame: Frame): Promise<void> {
  const before = (await seenBy(frame)).contextmenu.length;
  await altRightClickOn(page, frame, "#save");
  await expect
    .poll(async () => (await seenBy(frame)).contextmenu.slice(before))
    .toEqual([{ prevented: false }]);
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
}

/** Starts the picker and waits until it runs in the inner frame too. */
async function startPicker(page: Page, inner: Frame): Promise<void> {
  const picking = await listenFor(inner, "pick");
  await page.evaluate(() => window.wrongclick.startPicker());
  await picking();
}

/** Delivers every hover message late, as on a slow computer. */
async function delayHoverMessages(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = window.addEventListener;
    const addEventListener = (type: string, listener: unknown, options?: object) => {
      const handle = listener as (event: unknown) => void;
      const late = (event: MessageEvent) => {
        const { data, origin, source, currentTarget } = event;
        if (data?.message?.type !== "hover") return handle(event);
        // The event forgets its currentTarget after it was delivered.
        const copy = { type, data, origin, source, currentTarget };
        setTimeout(() => handle(copy), 200);
      };
      const isMessage = type === "message";
      original.call(window, type, (isMessage ? late : listener) as EventListener, options);
    };
    Object.assign(window, { addEventListener });
  });
}

async function expectHighlightOn(page: Page, frame: Page | Frame, selector: string): Promise<void> {
  const target = await centerOf(frame, selector);
  await expect
    .poll(async () => {
      const box = await page.locator("wrongclick-ui .highlight").boundingBox();
      if (!box) return false;
      const distance = Math.abs(box.x + box.width / 2 - target.x);
      return distance <= 1 && Math.abs(box.y + box.height / 2 - target.y) <= 1;
    })
    .toBe(true);
}

for (const depth of [2, 3]) {
  test(`F13 F10 F11: the full flow works ${depth} connected frames deep`, async ({
    page,
    cspViolations,
  }) => {
    await openFixture(page, "plain.html");
    let frame = await addConnected(page, 1);
    for (let level = 2; level <= depth; level++) frame = await addConnected(frame, level);
    await altRightClickOn(page, frame, "#save");
    await expectHighlightOn(page, frame, "#save");
    const payload = await sendReport(page, page);
    expect(await idOfReportedElement(page, payload)).toBe("save");
    expect(payload.page.url).toBe(page.url());
    expect(payload.frame).toMatchObject({
      url: frame.url(),
      title: "Connected child page",
      crossOrigin: true,
    });
    expect(payload.frame?.path).toHaveLength(depth);
    expect(cspViolations).toEqual([]);
  });
}

test("F13: the middle frame itself still works", async ({ page }) => {
  const { middle } = await openNested(page);
  await altRightClickOn(page, middle, "#save");
  expect((await sendReport(page, page)).frame?.path).toHaveLength(1);
});

test("F13: works through a same-origin frame of the middle frame", async ({ page }) => {
  await openFixture(page, "plain.html");
  const middle = await addConnected(page, 1);
  await middle.evaluate(
    (src) =>
      new Promise((resolve) => {
        const frame = document.createElement("iframe");
        frame.addEventListener("load", resolve, { once: true });
        frame.src = src;
        frame.width = "450";
        frame.height = "300";
        document.body.prepend(frame);
      }),
    fixture("child.html"),
  );
  const inner = await addConnected(middle.childFrames()[0] as Frame, 2);
  await altRightClickOn(page, inner, "#save");
  await expectHighlightOn(page, inner, "#save");
  const payload = await sendReport(page, page);
  expect(payload.frame?.path).toHaveLength(3);
  expect(await idOfReportedElement(page, payload)).toBe("save");
});

test("F13: works when the top page calls init() last, with its own trigger", async ({ page }) => {
  await page.route("**/fixtures/init.js", (route) => route.fulfill({ body: "" }));
  const { inner } = await openNested(page);
  await expectNativeMenu(page, inner);
  await page.evaluate(() => {
    window.wrongclick = Wrongclick.init({
      endpoint: "/api/feedback",
      trigger: { mode: "always" },
      frames: { allowedOrigins: ["http://widgets.test"] },
    });
  });
  // The frames look for a parent at most once a second.
  await expect(async () => {
    await page.mouse.move(5, 5);
    await rightClickOn(page, inner, "#save");
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 8000 });
  expect((await sendReport(page, page)).element.attributes.id).toBe("save");
});

test("F13 F4: a frame that the middle frame doesn't list can't connect", async ({ page }) => {
  await openFixture(page, "plain.html", {
    // Listing it in the top page isn't enough: each page decides about its own frames.
    frames: { allowedOrigins: ["http://widgets.test", "http://other.test"] },
  });
  const middle = await addConnected(page, 1, { allowedOrigins: [] });
  await expectNativeMenu(page, await addConnected(middle, 2));
});

test("F13 F7: destroy() in the top page or the middle frame gives back the native menu", async ({
  page,
}) => {
  for (const which of ["top", "middle"] as const) {
    const { middle, inner } = await openNested(page);
    await altRightClickOn(page, inner, "#save");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    if (which === "top") await page.evaluate(() => window.wrongclick.destroy());
    else await middle.evaluate(() => window.connection.destroy());
    await expectNativeMenu(page, inner);
  }
});

test("F13 F7: when the top page stops answering, the inner frame disconnects", async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener("message", (event) => {
      if (document.title === "broken") event.stopImmediatePropagation();
    });
  });
  const { inner } = await openNested(page);
  await altRightClickOn(page, inner, "#save");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    document.title = "broken";
  });
  await altRightClickOn(page, inner, "#save");
  await page.waitForTimeout(1300);
  await expectNativeMenu(page, inner);
});

test("F13 P3: a private area in the middle frame covers the frame inside it", async ({ page }) => {
  await openFixture(page, "plain.html");
  const middle = await addConnected(page, 1);
  await middle.evaluate(() => document.body.setAttribute("data-wrongclick-private", ""));
  const inner = await addConnected(middle, 2, { capture: { formValues: "all" } });
  await altRightClickOn(page, inner, "[name=qty]");
  const payload = await sendReport(page, page);
  expect(payload.element).toMatchObject({ text: null, attributes: {}, formValues: [] });
  expect(payload.frame?.title).toBeNull();
});

test("F13 WCAG: closing gives the focus back to the field in the inner frame", async ({ page }) => {
  const { inner } = await openNested(page);
  await inner.locator("[name=qty]").focus();
  await altRightClickOn(page, inner, "#save");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
  await expect(inner.locator("[name=qty]")).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.type("4");
  await expect(inner.locator("[name=qty]")).toHaveValue("34");
});

test("F13 T4: the picker highlights and picks in the inner frame", async ({ page }) => {
  const { middle, inner } = await openNested(page);
  await startPicker(page, inner);
  for (const frame of [middle, inner, middle, inner]) {
    const { x, y } = await centerOf(frame, "#save");
    await page.mouse.move(x, y, { steps: 3 });
    await expectHighlightOn(page, frame, "#save");
  }
  await page.mouse.down();
  await page.mouse.up();
  const payload = await sendReport(page, page);
  expect(await idOfReportedElement(page, payload)).toBe("save");
  expect(payload.frame?.path).toHaveLength(2);
  expect((await seenBy(inner)).click).toBe(0);
});

test("F13 T4: a late message from a frame doesn't move the highlight back", async ({ page }) => {
  await delayHoverMessages(page);
  const { middle, inner } = await openNested(page);
  await startPicker(page, inner);
  for (const owner of [middle, page]) {
    const from = await centerOf(inner, "#save");
    await page.mouse.move(from.x, from.y, { steps: 3 });
    await expectHighlightOn(page, inner, "#save");
    // Over something else in the inner frame, and out of it before its message arrives.
    const other = await centerOf(inner, "[name=qty]");
    await page.mouse.move(other.x, other.y);
    const to = await centerOf(owner, owner === page ? "h1" : "#save");
    await page.mouse.move(to.x, to.y);
    // Long enough for the late messages to arrive through both frames.
    await page.waitForTimeout(600);
    await expectHighlightOn(page, owner, owner === page ? "h1" : "#save");
  }
});

test("F13 T4: Esc in the inner frame cancels the picker everywhere", async ({ page }) => {
  const { middle, inner } = await openNested(page);
  await inner.locator("[name=qty]").focus();
  await startPicker(page, inner);
  const point = await centerOf(inner, "#save");
  await page.mouse.move(point.x, point.y, { steps: 3 });
  await expectHighlightOn(page, inner, "#save");
  await page.keyboard.press("Escape");
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
  for (const frame of [inner, middle]) {
    const { x, y } = await centerOf(frame, "#save");
    await page.mouse.click(x, y);
    await expect.poll(async () => (await seenBy(frame)).click).toBe(1);
  }
});

/** Starts listening in the frame. The result waits until a message of this type has arrived. */
async function listenFor(frame: Frame, type: string): Promise<() => Promise<void>> {
  const handle = await frame.evaluateHandle(
    (wanted) => ({
      received: new Promise<void>((resolve) => {
        window.addEventListener("message", ({ data }) => {
          if (data.message.type === wanted) resolve();
        });
      }),
    }),
    type,
  );
  return () => handle.evaluate(({ received }) => received);
}

/** Alt + right-click without moving the pointer, so the frame gets no reason to ask again. */
async function altRightClickInPlace(page: Page): Promise<void> {
  await page.keyboard.down("Alt");
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "right" });
  await page.keyboard.up("Alt");
}

test("F13: enable() reaches the inner frame at once, also when it loaded while disabled", async ({
  page,
}) => {
  await openFixture(page, "plain.html");
  await page.evaluate(() => window.wrongclick.disable());
  const middle = await addConnected(page, 1);
  const inner = await addConnected(middle, 2);
  const { x, y } = await centerOf(inner, "#save");
  await page.mouse.move(x, y);
  await altRightClickInPlace(page);
  await expect.poll(async () => (await seenBy(inner)).contextmenu).toEqual([{ prevented: false }]);

  const isReady = await listenFor(inner, "ready");
  await page.evaluate(() => window.wrongclick.enable());
  await isReady();
  await altRightClickInPlace(page);
  await expect(page.getByRole("menu")).toBeVisible();
});

test("F13 F7: the inner frame hears that the menu opened, so it stays connected", async ({
  page,
}) => {
  const { inner } = await openNested(page);
  const isOpened = await listenFor(inner, "opened");
  await altRightClickOn(page, inner, "#save");
  await isOpened();
});

test("F13 T4: canceling in the top page also ends the picker in the inner frame", async ({
  page,
}) => {
  const { inner } = await openNested(page);
  await page.locator("body > #save").focus();
  await startPicker(page, inner);
  const { x, y } = await centerOf(inner, "#save");
  await page.mouse.move(x, y, { steps: 3 });
  await expectHighlightOn(page, inner, "#save");
  // The message needs a few milliseconds through two frames, and this click is faster.
  const isOver = await listenFor(inner, "unpick");
  await page.keyboard.press("Escape");
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
  await isOver();
  await page.mouse.click(x, y);
  await expect.poll(async () => (await seenBy(inner)).click).toBe(1);
});
