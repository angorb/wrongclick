import type { Frame, Page } from "@playwright/test";
import {
  altRightClick,
  centerOf,
  chooseTypeAndWrite,
  expect,
  fixture,
  idOfReportedElement,
  innermostFrame,
  seenBy,
  sendReport,
  test,
} from "./helpers";

const CONNECTED = "http://widgets.test/test/fixtures/child-connected.html";

function withOptions(address: string, options: object): string {
  return `${address}?options=${encodeURIComponent(JSON.stringify(options))}`;
}

async function altRightClickOn(page: Page, owner: Page | Frame, selector: string): Promise<void> {
  const { x, y } = await centerOf(owner, selector);
  await altRightClick(page, x, y);
}

/** Adds an iframe to the page, or to a parent inside it, and waits until it has loaded. */
async function addFrame(owner: Page | Frame, src: string, sandbox?: string): Promise<Frame> {
  const handle = await owner.evaluateHandle(
    ([address, flags]) =>
      new Promise<HTMLIFrameElement>((resolve) => {
        const frame = document.createElement("iframe");
        frame.addEventListener("load", () => resolve(frame), { once: true });
        if (flags !== undefined) frame.setAttribute("sandbox", flags);
        frame.src = address;
        frame.width = "400";
        frame.height = "200";
        document.body.append(frame);
      }),
    [src, sandbox] as const,
  );
  return (await handle.contentFrame()) as Frame;
}

async function expectNativeMenu(page: Page, frame: Frame, selector = "#save"): Promise<void> {
  const before = (await seenBy(frame)).contextmenu.length;
  await altRightClickOn(page, frame, selector);
  await expect
    .poll(async () => (await seenBy(frame)).contextmenu.slice(before))
    .toEqual([{ prevented: false }]);
  await expect(page.locator("wrongclick-ui")).toHaveCount(0);
}

test.describe("same-origin frames", () => {
  for (const name of ["iframe-same.html", "iframe-nested.html", "iframe-scaled.html"]) {
    test(`F1 F2 F10 F11: the full flow works from ${name}`, async ({ page, cspViolations }) => {
      await page.goto(fixture(name));
      const frame = innermostFrame(page);
      await altRightClickOn(page, frame, "#save");
      const payload = await sendReport(page, page);
      expect(await idOfReportedElement(page, payload)).toBe("save");
      expect(payload.page.url).toBe(page.url());
      expect(payload.frame).toMatchObject({
        url: frame.url(),
        title: "Child page",
        crossOrigin: false,
      });
      expect(payload.frame?.path).toHaveLength(name === "iframe-nested.html" ? 2 : 1);
      expect(cspViolations).toEqual([]);
    });
  }

  test("F1: works in a frame that was added later, also inside a frame", async ({ page }) => {
    await page.goto(fixture("plain.html"));
    const outer = await addFrame(page, fixture("child.html"));
    const inner = await addFrame(outer, fixture("child.html"));
    await altRightClickOn(page, inner, "#save");
    const payload = await sendReport(page, page);
    expect(payload.frame?.path).toHaveLength(2);
    expect(await idOfReportedElement(page, payload)).toBe("save");
  });

  test("F1 S5: works in a frame inside a shadow root", async ({ page }) => {
    await page.goto(fixture("plain.html"));
    await page.evaluate((src) => {
      const host = document.createElement("div");
      document.body.append(host);
      const frame = document.createElement("iframe");
      frame.src = src;
      host.attachShadow({ mode: "open" }).append(frame);
    }, fixture("child.html"));
    await expect.poll(() => page.frames().length).toBe(2);
    const frame = innermostFrame(page);
    await frame.waitForLoadState();
    await altRightClickOn(page, frame, "#save");
    const payload = await sendReport(page, page);
    expect(payload.frame?.path[0]?.shadowPath).toHaveLength(1);
    expect(await idOfReportedElement(page, payload)).toBe("save");
  });

  test("F1: works after a frame navigates, and the highlight disappears when it does", async ({
    page,
  }) => {
    await page.goto(fixture("iframe-same.html"));
    const frame = innermostFrame(page);
    await frame.goto(fixture("order.html"));
    // This page calls init() itself, so go on to one that doesn't.
    await frame.goto(`${fixture("child.html")}?second`);
    await altRightClickOn(page, frame, "#save");
    const highlight = page.locator("wrongclick-ui .highlight");
    await expect(highlight).toBeVisible();
    await frame.goto(fixture("child.html"));
    await expect(highlight).toBeHidden();
    const payload = await sendReport(page, page);
    expect(payload.frame?.url).toContain("?second");
  });

  test("F1: frames.sameOrigin false turns it off", async ({ page }) => {
    const options = { frames: { sameOrigin: false } };
    await page.goto(withOptions(fixture("iframe-same.html"), options));
    await expectNativeMenu(page, innermostFrame(page));
  });

  test("F2: the highlight is on the element and never sticks out of the frame", async ({
    page,
  }) => {
    await page.goto(fixture("iframe-scaled.html"));
    const frame = innermostFrame(page);
    await altRightClickOn(page, frame, "#save");
    const highlight = page.locator("wrongclick-ui .highlight");
    const target = await frame.locator("#save").boundingBox();
    const box = await highlight.boundingBox();
    for (const side of ["x", "y", "width", "height"] as const) {
      expect(Math.abs((box?.[side] ?? 0) - (target?.[side] ?? 9))).toBeLessThan(1);
    }
    await page.keyboard.press("Escape");

    await frame.evaluate(() => {
      document.body.style.height = "5000px";
    });
    const outside = await page.locator("iframe").boundingBox();
    if (!outside) throw new Error("No iframe");
    await altRightClick(page, outside.x + 100, outside.y + outside.height - 30);
    const clipped = await highlight.boundingBox();
    expect((clipped?.y ?? 0) + (clipped?.height ?? 9999)).toBeLessThanOrEqual(
      outside.y + outside.height,
    );
  });

  for (const name of ["iframe-same.html", "iframe-cross.html"])
    test(`WCAG: closing gives the focus back to the field in ${name}`, async ({ page }) => {
      await page.goto(fixture(name));
      const frame = innermostFrame(page);
      await frame.locator("[name=qty]").focus();
      await altRightClickOn(page, frame, "#save");
      await expect(page.getByRole("menuitem", { name: "Bug report" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(frame.locator("[name=qty]")).toBeFocused();
      await page.keyboard.type("9");
      await expect(frame.locator("[name=qty]")).toHaveValue(/9/);
    });

  test("F8: a frame with its own instance handles its own right-clicks", async ({ page }) => {
    await page.goto(fixture("plain.html"));
    const frame = await addFrame(page, fixture("child-own-init.html"));
    const nested = await addFrame(frame, fixture("child.html"));
    for (const clicked of [frame, nested]) {
      await altRightClickOn(page, clicked, "#save");
      await expect(frame.getByRole("menu")).toBeVisible();
      await expect(page.locator("wrongclick-ui")).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    await frame.evaluate(() => window.wrongclick.destroy());
    await altRightClickOn(page, frame, "#save");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");

    // The outer page is already listening in this frame when the frame calls init().
    await frame.evaluate(() => {
      const { Wrongclick } = window as unknown as { Wrongclick: { init(options: object): never } };
      window.wrongclick = Wrongclick.init({ endpoint: "/api/feedback" });
    });
    await altRightClickOn(page, frame, "#save");
    await expect(frame.getByRole("menu")).toBeVisible();
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);
  });

  test("F9: works when the whole application is in someone else's iframe", async ({ page }) => {
    await page.goto(`http://portal.test${fixture("iframe-app.html")}`);
    const app = innermostFrame(page);
    await altRightClickOn(page, app, "#total");
    const payload = await sendReport(page, app);
    expect(payload.frame).toBeNull();
    expect(payload.page.url).toBe(app.url());
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);
  });

  test("F9: works in a sandboxed iframe that may only run scripts", async ({ page }) => {
    await page.goto(`http://portal.test${fixture("plain.html")}`);
    const app = await addFrame(page, `http://erp.test${fixture("order.html")}`, "allow-scripts");
    await altRightClickOn(page, app, "#total");
    await chooseTypeAndWrite(page, app);
    await page.keyboard.press("Escape");
    await app.getByRole("button", { name: "Discard" }).click();
    await expect(app.locator("wrongclick-ui")).toHaveCount(0);
  });

  test("L7: frames that share document.domain work", async ({ page }) => {
    await page.goto(`http://a.corp.test${fixture("iframe-domain.html")}`);
    const frame = innermostFrame(page);
    await altRightClickOn(page, frame, "#save");
    const payload = await sendReport(page, page);
    expect(await idOfReportedElement(page, payload)).toBe("save");
  });

  test("L7: a frame that refuses access keeps its native menu, without errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // Playwright can't look into these frames in Firefox, so they report to the page instead.
    await page.addInitScript(() => {
      const reports: unknown[] = [];
      Object.assign(window, { reports });
      window.addEventListener("message", (event) => reports.push(event.data));
      window.addEventListener("contextmenu", (event) => {
        window.parent.postMessage({ prevented: event.defaultPrevented }, "*");
      });
    });
    const expectNativeMenuAt = async (x: number, y: number) => {
      await page.evaluate(() => (window as unknown as { reports: [] }).reports.splice(0));
      await altRightClick(page, x, y);
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { reports: [] }).reports))
        .toEqual([{ prevented: false }]);
      await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    };

    await page.goto(`http://a.corp.test${fixture("iframe-domain-refused.html")}`);
    await expectNativeMenuAt(220, 180);

    // This frame allowed access first, and changed its mind after we attached to it.
    await page.goto(`http://a.corp.test${fixture("iframe-same.html")}`);
    await altRightClick(page, 220, 180);
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await innermostFrame(page).evaluate(() => {
      document.domain = "corp.test";
    });
    await page.mouse.move(700, 500);
    await expectNativeMenuAt(220, 180);

    // The same, but it also rewrites itself, which we watch for.
    await page.goto(`http://a.corp.test${fixture("iframe-same.html")}`);
    await innermostFrame(page).evaluate(() => {
      document.domain = "corp.test";
      document.open();
      document.write("<!doctype html><p>Rewritten</p>");
      document.close();
    });
    await altRightClick(page, 220, 180);
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("F12: destroy() leaves no listener or element in any frame", async ({ page }) => {
    // Records listeners on every window and document. Ours all have a signal to remove them.
    await page.addInitScript(() => {
      const listeners: { type: string; signal?: AbortSignal }[] = [];
      Object.assign(window, { listeners });
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (type, listener, options) {
        if (this === window || this === document) {
          listeners.push({
            type,
            signal: typeof options === "object" ? options.signal : undefined,
          });
        }
        return add.call(this, type, listener, options);
      };
    });
    await page.goto(fixture("iframe-nested.html"));
    await altRightClickOn(page, innermostFrame(page), "#save");
    await expect(page.getByRole("menu")).toBeVisible();

    const count = (frame: Frame) =>
      frame.evaluate(() => {
        const { listeners } = window as unknown as { listeners: { signal?: AbortSignal }[] };
        const ours = listeners.filter((listener) => listener.signal);
        const active = ours.filter((listener) => !listener.signal?.aborted);
        return {
          ours: ours.length > 0,
          active: active.length,
          elements: document.querySelectorAll("wrongclick-ui").length,
          marks: Object.getOwnPropertySymbols(document).filter(
            (s) => s.description === "wrongclick",
          ).length,
        };
      });
    for (const frame of page.frames()) {
      expect(await count(frame)).toMatchObject({ ours: true });
      expect((await count(frame)).active).toBeGreaterThan(0);
    }
    await page.evaluate(() => window.wrongclick.destroy());
    for (const frame of page.frames()) {
      expect(await count(frame)).toEqual({ ours: true, active: 0, elements: 0, marks: 0 });
    }
    // Rewriting a frame must not bring us back.
    await page.evaluate(() => {
      const doc = document.querySelector("iframe")?.contentDocument;
      doc?.open();
      doc?.write("<p>Rewritten</p>");
      doc?.close();
    });
    expect((await count(page.frames()[1] as Frame)).active).toBe(0);
  });
});

test.describe("framesets", () => {
  const frameNamed = (page: Page, name: string) => page.frame(name) as Frame;

  test("L1 F10: the full flow works in a frameset", async ({ page, cspViolations }) => {
    await page.goto(fixture("frameset.html"));
    const main = frameNamed(page, "main");
    await altRightClickOn(page, main, "#save");
    await expect(main.locator("wrongclick-ui .highlight")).toBeVisible();
    const payload = await sendReport(page, main);
    expect(payload.page.title).toBe("Frameset");
    expect(payload.frame?.path).toMatchObject([
      { selector: "html > frameset > frame:nth-of-type(2)" },
    ]);
    expect(await idOfReportedElement(page, payload)).toBe("save");
    expect(cspViolations).toEqual([]);
  });

  test("L1: a frame inside a frameset page shows its UI in that page", async ({ page }) => {
    await page.goto(fixture("frameset-mixed.html"));
    const main = frameNamed(page, "main");
    await altRightClickOn(page, innermostFrame(page), "#save");
    const payload = await sendReport(page, main);
    expect(payload.frame?.path).toHaveLength(2);
    expect(await idOfReportedElement(page, payload)).toBe("save");
  });

  test("L1: a frame too small for the form uses the largest frame, without highlight", async ({
    page,
  }) => {
    await page.goto(fixture("frameset-mixed.html"));
    const main = frameNamed(page, "main");
    await altRightClickOn(page, frameNamed(page, "header"), "#save");
    await expect(main.getByRole("menu")).toBeVisible();
    await expect(main.locator("wrongclick-ui .highlight")).toBeHidden();
    const payload = await sendReport(page, main);
    expect(payload.frame?.path).toHaveLength(1);
    expect(await idOfReportedElement(page, payload)).toBe("save");
  });

  test("L1 F5: a cross-origin frame uses the largest same-origin frame", async ({ page }) => {
    await page.goto(fixture("frameset-mixed.html"));
    const main = frameNamed(page, "main");
    await altRightClickOn(page, frameNamed(page, "widgets"), "#save");
    await expect(main.locator("wrongclick-ui .highlight")).toBeHidden();
    const payload = await sendReport(page, main);
    expect(payload.frame?.crossOrigin).toBe(true);
    expect(await idOfReportedElement(page, payload)).toBe("save");
  });

  test("L1 F7: without any same-origin frame the native menu stays", async ({ page }) => {
    await page.goto(fixture("frameset-cross-only.html"));
    await expectNativeMenu(page, frameNamed(page, "widgets"));
  });

  for (const change of ["reloads", "is rewritten"]) {
    test(`U6 L1: the text survives when the frame that shows the form ${change}`, async ({
      page,
    }) => {
      await page.goto(fixture("frameset.html"));
      const main = frameNamed(page, "main");
      await altRightClickOn(page, main, "#save");
      await chooseTypeAndWrite(page, main);
      if (change === "reloads") {
        await main.goto(`${fixture("child.html")}?second`);
      } else {
        await page.evaluate(() => {
          const doc = document.querySelectorAll("frame")[1]?.contentDocument;
          doc?.open();
          doc?.write("<!doctype html><p>Rewritten</p>");
          doc?.close();
        });
      }
      await expect(main.getByRole("textbox", { name: "Message" })).toHaveValue("Total is wrong");
      const sent = page.waitForRequest("**/api/feedback");
      await main.getByRole("button", { name: "Submit" }).click();
      expect((await sent).postDataJSON()).toMatchObject({
        type: "bug",
        message: "Total is wrong",
        element: { selector: "html > body > button" },
      });
    });
  }
});

test.describe("connected cross-origin frames", () => {
  test("F3 F10: the full flow reports the element inside the frame", async ({
    page,
    cspViolations,
  }) => {
    await page.goto(fixture("iframe-cross.html"));
    const frame = innermostFrame(page);
    await altRightClickOn(page, frame, "#save");
    const target = await frame.locator("#save").boundingBox();
    const box = await page.locator("wrongclick-ui .highlight").boundingBox();
    expect(Math.abs((box?.x ?? 0) - (target?.x ?? 9))).toBeLessThan(1);
    expect(Math.abs((box?.y ?? 0) - (target?.y ?? 9))).toBeLessThan(1);

    const payload = await sendReport(page, page);
    expect(await idOfReportedElement(page, payload)).toBe("save");
    expect(payload.page.url).toBe(page.url());
    expect(payload.element).toMatchObject({ tag: "button", text: "Save", formValues: null });
    expect(payload.frame).toEqual({
      path: [{ selector: "html > body > iframe", shadowPath: null, url: frame.url() }],
      url: frame.url(),
      title: "Connected child page",
      crossOrigin: true,
    });
    expect(cspViolations).toEqual([]);
  });

  test("F3: works when it is inside a same-origin frame, and for its own frames", async ({
    page,
  }) => {
    await page.goto(fixture("plain.html"));
    const middle = await addFrame(page, fixture("child.html"));
    const connected = await addFrame(middle, CONNECTED);
    const inner = await addFrame(connected, "/test/fixtures/child.html");
    await inner.locator("#save").scrollIntoViewIfNeeded();
    await altRightClickOn(page, inner, "#save");
    const payload = await sendReport(page, page);
    expect(payload.frame?.path).toHaveLength(3);
    expect(payload.frame?.crossOrigin).toBe(true);
    expect(await idOfReportedElement(page, payload)).toBe("save");
  });

  test("F3: works inside a shadow root, and when the parent calls init() last", async ({
    page,
  }) => {
    await page.goto(fixture("plain.html"));
    await page.evaluate((src) => {
      window.wrongclick.destroy();
      const host = document.createElement("div");
      document.body.append(host);
      const frame = document.createElement("iframe");
      frame.src = src;
      host.attachShadow({ mode: "open" }).append(frame);
    }, CONNECTED);
    await expect.poll(() => page.frames().length).toBe(2);
    const frame = innermostFrame(page);
    await frame.waitForLoadState();
    await page.evaluate(() => {
      const { Wrongclick } = window as unknown as { Wrongclick: { init(options: object): never } };
      window.wrongclick = Wrongclick.init({
        endpoint: "/api/feedback",
        frames: { allowedOrigins: ["http://widgets.test"] },
      });
    });
    // The frame looks for its parent when the pointer comes in, before any click.
    const { x, y } = await centerOf(frame, "#save");
    await page.mouse.move(x, y);
    await page.waitForTimeout(200);
    await altRightClick(page, x, y);
    const payload = await sendReport(page, page);
    expect(await idOfReportedElement(page, payload)).toBe("save");
  });

  test("F6: the frame's own capture settings apply, and the parent's don't", async ({ page }) => {
    const parentOptions = { capture: { formValues: "all", formValuesScope: "form" } };
    await page.goto(withOptions(fixture("plain.html"), parentOptions));
    const silent = await addFrame(page, CONNECTED);
    await altRightClickOn(page, silent, "[name=qty]");
    expect((await sendReport(page, page)).element.formValues).toBeNull();

    const frameOptions = { capture: { formValues: "all", captureText: false } };
    const open = await addFrame(page, withOptions(CONNECTED, frameOptions));
    await altRightClickOn(page, open, "[name=qty]");
    const payload = await sendReport(page, page);
    expect(payload.element.text).toBeNull();
    expect(payload.element.formValues).toMatchObject([{ name: "qty", value: "3" }]);
  });

  test("F5 F6: nothing private is sent up, and no settings are sent down", async ({ page }) => {
    await page.addInitScript(() => {
      const messages: string[] = [];
      Object.assign(window, { messages });
      window.addEventListener("message", (event) => messages.push(JSON.stringify(event.data)));
    });
    await page.goto(fixture("plain.html"));
    const options = { capture: { formValues: "all" } };
    const frame = await addFrame(page, withOptions(CONNECTED, options));
    await altRightClickOn(page, frame, "#private");
    await sendReport(page, page);
    const messagesIn = (owner: Page | Frame) =>
      owner.evaluate(() => (window as unknown as { messages: string[] }).messages.join("\n"));
    expect(await messagesIn(page)).toContain('"open"');
    expect(await messagesIn(page)).not.toContain("SECRET");
    const down = await messagesIn(frame);
    expect(down).toContain('"ready"');
    expect(down).not.toMatch(/feedback|endpoint|bug/i);
  });

  test("P3: a private area around the iframe also covers what the frame sends", async ({
    page,
  }) => {
    await page.goto(fixture("plain.html"));
    await page.evaluate(() => document.body.setAttribute("data-wrongclick-private", ""));
    const frame = await addFrame(page, withOptions(CONNECTED, { capture: { formValues: "all" } }));
    await altRightClickOn(page, frame, "[name=qty]");
    const payload = await sendReport(page, page);
    expect(payload.element).toMatchObject({ text: null, attributes: {}, formValues: [] });
    expect(payload.frame?.title).toBeNull();
  });

  test("F7: a parent that stops answering gets disconnected", async ({ page }) => {
    // Lets the test break the parent page: messages stop arriving, without a goodbye.
    await page.addInitScript(() => {
      window.addEventListener("message", (event) => {
        if (document.title === "broken") event.stopImmediatePropagation();
      });
    });
    await page.goto(fixture("iframe-cross.html"));
    const frame = innermostFrame(page);
    await altRightClickOn(page, frame, "#save");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      document.title = "broken";
    });
    await altRightClickOn(page, frame, "#save");
    await page.waitForTimeout(1200);
    await expectNativeMenu(page, frame);
  });

  test("F7: a disconnected frame leaves right-click alone", async ({ page }) => {
    await page.goto(fixture("iframe-cross.html"));
    const frame = innermostFrame(page);
    await altRightClickOn(page, frame, "#save");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await frame.evaluate(() => window.connection.destroy());
    await expectNativeMenu(page, frame);
  });

  test("F4: a sandboxed frame without an origin can't connect", async ({ page }) => {
    await page.goto(fixture("plain.html"));
    const frame = await addFrame(page, CONNECTED, "allow-scripts");
    await expectNativeMenu(page, frame);
  });

  test("F4: forged and malformed messages are ignored", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(fixture("plain.html"));
    const other = await addFrame(page, `http://other.test${fixture("child.html")}`);
    const allowed = await addFrame(page, `http://widgets.test${fixture("child.html")}`);

    const element = {
      selector: "html",
      shortSelector: "html",
      shadowPath: null,
      tag: "html",
      text: "forged",
      attributes: {},
      rect: { x: 0, y: 0, width: 1, height: 1 },
      formValues: null,
    };
    const message = {
      type: "open",
      point: { x: 1, y: 1 },
      rect: null,
      target: { element, frame: { pageUrl: "", path: [], url: "http://widgets.test/", title: "" } },
    };
    const send = (from: Page | Frame, content: unknown) =>
      from.evaluate((data) => {
        window.parent.postMessage({ channel: "wrongclick", message: data }, "http://erp.test");
      }, content);

    await send(other, message); // An origin that isn't on the list.
    await send(page, message); // Not from a frame at all.
    await send(allowed, { ...message, target: { element: { ...element, tag: 1 } } });
    await send(allowed, { ...message, target: undefined });
    await page.waitForTimeout(300);
    await expect(page.locator("wrongclick-ui")).toHaveCount(0);
    // The same message is fine from an allowed frame, so the checks above mean something.
    await send(allowed, message);
    await expect(page.getByRole("menu")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("F4: a frame ignores answers that don't come from its parent's origin", async ({ page }) => {
    await page.goto(`http://portal.test${fixture("plain.html")}`);
    const frame = await addFrame(page, CONNECTED);
    await page.evaluate(() => {
      const target = document.querySelector("iframe")?.contentWindow;
      target?.postMessage({ channel: "wrongclick", message: { type: "ready" } }, "*");
    });
    await expectNativeMenu(page, frame);
  });
});
