import type { Page, Request } from "@playwright/test";
import { defaultLabels } from "../../src/ui/labels";
import { altRightClickOn, chooseTypeAndWrite, expect, openFixture, test } from "./helpers";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const alert = (page: Page) => page.getByRole("alert");
const status = (page: Page) => page.getByRole("status");

/** What the host callbacks in these tests were called with. */
declare global {
  interface Window {
    calls: { name: string; values: unknown[] }[];
  }
}
const callsOf = (page: Page, name: string) =>
  page.evaluate((wanted) => window.calls.filter((call) => call.name === wanted), name);

/** Opens the order page and calls `init`, which starts Wrongclick with callbacks. */
async function start(page: Page, init: () => void): Promise<Request[]> {
  const requests: Request[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/")) requests.push(request);
  });
  await openFixture(page, "order.html");
  await page.evaluate(() => {
    window.calls = [];
    window.wrongclick.destroy();
  });
  await page.evaluate(init);
  return requests;
}

async function writeAndSubmit(page: Page): Promise<void> {
  await altRightClickOn(page, page, "#total");
  await chooseTypeAndWrite(page, page);
  await button(page, "Submit").click();
}

const expectTextKept = (page: Page) =>
  expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("Total is wrong");

test("N2: sends headers from an object", async ({ page }) => {
  const requests = await start(page, () => {
    Wrongclick.init({ endpoint: "/api/feedback", headers: { "X-CSRF-Token": "abc" } });
  });
  await writeAndSubmit(page);
  await expect(status(page)).toHaveText(defaultLabels.success);
  expect(await requests[0]?.headerValue("x-csrf-token")).toBe("abc");
  expect(await requests[0]?.headerValue("content-type")).toBe("application/json");
});

test("N2: asks for the headers again on every attempt", async ({ page }) => {
  const requests = await start(page, () => {
    let count = 0;
    Wrongclick.init({
      endpoint: "/api/error",
      headers: async () => ({ Authorization: `Bearer ${++count}`, "Content-Type": "text/plain" }),
    });
  });
  await writeAndSubmit(page);
  await button(page, "Try again").click();
  await expect.poll(() => requests.length).toBe(2);
  const sent = await Promise.all(requests.map((request) => request.headerValue("authorization")));
  expect(sent).toEqual(["Bearer 1", "Bearer 2"]);
  expect(await requests[0]?.headerValue("content-type")).toBe("application/json");
});

test("N3: passes credentials to fetch", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (address, options) => {
      window.calls.push({ name: "fetch", values: [options?.credentials] });
      return original(address, options);
    };
  });
  for (const credentials of [undefined, "omit", "same-origin", "include"] as const) {
    await openFixture(page, "order.html", { credentials });
    await page.evaluate(() => {
      window.calls = [];
    });
    await writeAndSubmit(page);
    await expect(status(page)).toHaveText(defaultLabels.success);
    expect((await callsOf(page, "fetch"))[0]?.values).toEqual([credentials ?? "same-origin"]);
  }
});

test("N4: context is read at submit, on every attempt, and setContext() replaces it", async ({
  page,
}) => {
  const requests = await start(page, () => {
    let count = 0;
    window.wrongclick = Wrongclick.init({
      endpoint: "/api/error",
      context: async () => ({ count: ++count, when: new Date(0), nothing: undefined }),
    });
  });
  await writeAndSubmit(page);
  await expect(button(page, "Try again")).toBeVisible();
  await button(page, "Try again").click();
  await expect(alert(page)).toContainText("500");
  await page.evaluate(() => {
    window.wrongclick.setContext("wrong" as never);
    window.wrongclick.setContext({ userId: "u_1" });
  });
  await button(page, "Try again").click();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests.map((request) => request.postDataJSON().context)).toEqual([
    { count: 1, when: "1970-01-01T00:00:00.000Z" },
    { count: 2, when: "1970-01-01T00:00:00.000Z" },
    { userId: "u_1" },
  ]);
});

const BROKEN_CONTEXTS: [string, () => void][] = [
  [
    "throws",
    () => {
      const context = () => {
        throw new Error("Host bug");
      };
      Wrongclick.init({ endpoint: "/api/feedback", context });
    },
  ],
  [
    "rejects",
    () => {
      const context = () => Promise.reject(new Error("Host bug"));
      Wrongclick.init({ endpoint: "/api/feedback", context });
    },
  ],
  [
    "is circular",
    () => {
      const context: Record<string, unknown> = {};
      context.self = context;
      Wrongclick.init({ endpoint: "/api/feedback", context });
    },
  ],
];
for (const [name, init] of BROKEN_CONTEXTS) {
  test(`N4: a context that ${name} is sent empty, with a warning`, async ({ page, pageErrors }) => {
    const warnings: string[] = [];
    page.on("console", (message) => warnings.push(message.text()));
    const requests = await start(page, init);
    await writeAndSubmit(page);
    await expect(status(page)).toHaveText(defaultLabels.success);
    expect(requests[0]?.postDataJSON().context).toEqual({});
    expect(warnings.join()).toContain("[wrongclick] context failed");
    expect(pageErrors).toEqual([]);
  });
}

test("N5: when headers throws nothing is sent, and the text stays", async ({
  page,
  pageErrors,
}) => {
  const requests = await start(page, () => {
    Wrongclick.init({
      endpoint: "/api/feedback",
      headers: () => Promise.reject(new Error("No token")),
      onError: (error) => window.calls.push({ name: "onError", values: [String(error)] }),
    });
  });
  await writeAndSubmit(page);
  await expect(alert(page)).toHaveText(defaultLabels.errorOther);
  await expectTextKept(page);
  expect(requests).toHaveLength(0);
  expect((await callsOf(page, "onError"))[0]?.values).toEqual(["Error: No token"]);
  expect(pageErrors).toEqual([]);
});

const NEVER_ENDING: [string, () => void][] = [
  [
    "context",
    () => {
      Wrongclick.init({
        endpoint: "/api/feedback",
        timeoutMs: 300,
        context: () => new Promise<never>(() => {}),
      });
    },
  ],
  [
    "headers",
    () => {
      Wrongclick.init({
        endpoint: "/api/feedback",
        timeoutMs: 300,
        headers: () => new Promise<never>(() => {}),
      });
    },
  ],
  [
    "beforeSend",
    () => {
      Wrongclick.init({
        endpoint: "/api/feedback",
        timeoutMs: 300,
        beforeSend: () => new Promise<never>(() => {}),
      });
    },
  ],
  [
    "transport",
    () => {
      Wrongclick.init({ timeoutMs: 300, transport: () => new Promise<never>(() => {}) });
    },
  ],
];
for (const [name, init] of NEVER_ENDING) {
  test(`N8: the timeout covers a ${name} that never ends`, async ({ page }) => {
    const requests = await start(page, init);
    await writeAndSubmit(page);
    await expect(alert(page)).toHaveText(defaultLabels.errorTimeout);
    await expectTextKept(page);
    expect(requests).toHaveLength(0);
  });
}

test("N8: a callback that ends after the timeout doesn't send anything", async ({ page }) => {
  const requests = await start(page, () => {
    Wrongclick.init({
      endpoint: "/api/feedback",
      timeoutMs: 200,
      headers: () => new Promise((resolve) => setTimeout(() => resolve({}), 500)),
    });
  });
  await writeAndSubmit(page);
  await expect(alert(page)).toHaveText(defaultLabels.errorTimeout);
  await page.waitForTimeout(600);
  expect(requests).toHaveLength(0);
});

test("N10: transport replaces fetch, and its signal ends when the form closes", async ({
  page,
}) => {
  const requests = await start(page, () => {
    Wrongclick.init({
      transport: (payload, { signal }) =>
        new Promise((_resolve, reject) => {
          window.calls.push({ name: "transport", values: [payload] });
          signal.addEventListener("abort", () => {
            window.calls.push({ name: "aborted", values: [] });
            reject(signal.reason);
          });
        }),
      onError: () => window.calls.push({ name: "onError", values: [] }),
    });
  });
  await writeAndSubmit(page);
  await expect(status(page)).toHaveText(defaultLabels.sending);
  expect((await callsOf(page, "transport"))[0]?.values[0]).toMatchObject({
    message: "Total is wrong",
    element: { attributes: { id: "total" } },
  });
  await page.keyboard.press("Escape");
  await button(page, "Discard").click();
  await expect.poll(async () => (await callsOf(page, "aborted")).length).toBe(1);
  // Closing the form isn't a failure.
  expect(await callsOf(page, "onError")).toEqual([]);
  expect(requests).toHaveLength(0);
});

test("N10: a transport that rejects is a failure, and resolving is a success", async ({ page }) => {
  await start(page, () => {
    let isFirst = true;
    Wrongclick.init({
      transport: async () => {
        if (!isFirst) return;
        isFirst = false;
        throw new Error("Queue is full");
      },
    });
  });
  await writeAndSubmit(page);
  await expect(alert(page)).toHaveText(defaultLabels.errorOther);
  await expectTextKept(page);
  await button(page, "Try again").click();
  await expect(status(page)).toHaveText(defaultLabels.success);
});

test("P5: beforeSend can redact anything, and starts from the original on every attempt", async ({
  page,
}) => {
  const requests = await start(page, () => {
    Wrongclick.init({
      endpoint: "/api/error",
      beforeSend: async (payload) => {
        payload.page.url += "#redacted";
        payload.element.text = null;
        payload.element.attributes.extra = "1";
        payload.context.added = true;
        return payload;
      },
    });
  });
  await writeAndSubmit(page);
  await button(page, "Try again").click();
  await expect.poll(() => requests.length).toBe(2);
  const [first, second] = requests.map((request) => request.postDataJSON());
  expect(first.page.url).toMatch(/[^#]#redacted$/);
  expect(first).toMatchObject({ element: { text: null, attributes: { extra: "1" } } });
  expect({ ...second, submittedAt: "" }).toEqual({ ...first, submittedAt: "" });
});

test("section 7: beforeSend returning false sends nothing and keeps the text", async ({ page }) => {
  const requests = await start(page, () => {
    const record = (name: string) => () => window.calls.push({ name, values: [] });
    Wrongclick.init({
      endpoint: "/api/feedback",
      beforeSend: () => false,
      onSuccess: record("onSuccess"),
      onError: record("onError"),
    });
  });
  await writeAndSubmit(page);
  await expect(status(page)).toHaveText(defaultLabels.notSent);
  await expectTextKept(page);
  await expect(button(page, "Submit")).toBeFocused();
  expect(requests).toHaveLength(0);
  expect(await page.evaluate(() => window.calls)).toEqual([]);
});

const BROKEN_HOOKS: [string, () => void][] = [
  [
    "throws",
    () => {
      const beforeSend = () => {
        throw new Error("Host bug");
      };
      Wrongclick.init({ endpoint: "/api/feedback", beforeSend });
    },
  ],
  [
    "forgets to return",
    () => {
      const beforeSend = (() => {}) as never;
      Wrongclick.init({ endpoint: "/api/feedback", beforeSend });
    },
  ],
  [
    "returns something else",
    () => {
      const beforeSend = (() => ({ ok: true })) as never;
      Wrongclick.init({ endpoint: "/api/feedback", beforeSend });
    },
  ],
];
for (const [name, init] of BROKEN_HOOKS) {
  test(`section 7: a beforeSend that ${name} fails without sending`, async ({
    page,
    pageErrors,
  }) => {
    const requests = await start(page, init);
    await writeAndSubmit(page);
    await expect(alert(page)).toHaveText(defaultLabels.errorOther);
    await expectTextKept(page);
    expect(requests).toHaveLength(0);
    expect(pageErrors).toEqual([]);
  });
}

test("section 7: onSuccess and onError get the payload and the error", async ({ page }) => {
  await start(page, () => {
    let count = 0;
    Wrongclick.init({
      endpoint: "/api/error",
      // Fails once at the server, then succeeds.
      beforeSend: (payload) => ({ ...payload, message: `Attempt ${++count}` }),
      onSuccess: (payload) => window.calls.push({ name: "onSuccess", values: [payload] }),
      onError: (error, payload) => {
        const { name, reason, status: code } = error as Error & Record<string, unknown>;
        window.calls.push({ name: "onError", values: [{ name, reason, code }, payload.reportId] });
      },
    });
  });
  await writeAndSubmit(page);
  await expect(alert(page)).toContainText("500");
  await page.route("**/api/error", (route) => route.fulfill({ status: 201 }));
  await button(page, "Try again").click();
  await expect(status(page)).toHaveText(defaultLabels.success);

  const [failure] = await callsOf(page, "onError");
  const [success] = await callsOf(page, "onSuccess");
  expect(failure?.values[0]).toEqual({ name: "SendError", reason: "status", code: 500 });
  expect(success?.values[0]).toMatchObject({ message: "Attempt 2", reportId: failure?.values[1] });
});

test("section 7: errors in onSuccess and onError never reach the page", async ({
  page,
  pageErrors,
}) => {
  await start(page, () => {
    let isFirst = true;
    Wrongclick.init({
      transport: async () => {
        if (!isFirst) return;
        isFirst = false;
        throw new Error("First attempt");
      },
      onError: () => {
        throw new Error("Host bug");
      },
      onSuccess: (() => Promise.reject(new Error("Host bug"))) as never,
    });
  });
  await writeAndSubmit(page);
  await expect(alert(page)).toHaveText(defaultLabels.errorOther);
  await button(page, "Try again").click();
  await expect(status(page)).toHaveText(defaultLabels.success);
  expect(pageErrors).toEqual([]);
});
