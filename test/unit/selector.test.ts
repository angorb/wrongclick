import { describe, expect, test, vi } from "vitest";
import { resolveCapture } from "../../src/capture/options";
import { buildSelector, selectorFor, shadowPath, shortSelector } from "../../src/capture/selector";
import { addFrame, addShadow, byId, render } from "./dom";

function expectExact(element: Element, root: Document | ShadowRoot = document): string {
  const selector = buildSelector(element);
  expect([...root.querySelectorAll(selector)], selector).toEqual([element]);
  return selector;
}

describe("S1 selector", () => {
  test("S1: is a path from html, with positions only where they are needed", () => {
    const target = render("<main><section></section><section><b id=target></b></section></main>");
    expect(expectExact(target)).toBe("html > body > main > section:nth-of-type(2) > b");
  });

  test("S1: works for html and body", () => {
    expect(expectExact(document.documentElement)).toBe("html");
    expect(expectExact(document.body)).toBe("html > body");
  });

  test("S1: tells apart an element and a deeper one with the same path", () => {
    const target = render("<div><p id=target></p></div>");
    const inner = document.createElement("html");
    inner.innerHTML = "<body><div><p></p></div></body>";
    document.body.append(inner);
    expectExact(target);
  });

  test("S3: escapes tag names from old Office pages", () => {
    const target = render("<o:p id=target>x</o:p>");
    expect(expectExact(target)).toBe("html > body > o\\:p");
  });

  test("S4: works for SVG, including camelCase tags", () => {
    render("<svg><g></g><g><linearGradient id=target></linearGradient><path id=path /></g></svg>");
    expectExact(byId("target"));
    expectExact(byId("path"));
  });

  test("S4: tells apart HTML and SVG siblings with the same tag name", () => {
    const parent = render("<div id=target></div>");
    const html = document.createElement("a");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "a");
    parent.append(html, svg);
    expectExact(html);
    expectExact(svg);
  });

  test("S1: works for an element whose tag name can't be written as a selector", () => {
    const element = document.createElementNS("http://www.w3.org/1999/xhtml", "UPPER");
    document.body.append(element, document.createElement("upper"));
    expectExact(element);
  });
});

describe("L5 legacy markup", () => {
  test("L5: duplicate IDs don't matter", () => {
    render("<p id=same></p><p id=same></p><b id=target></b>");
    const second = document.querySelectorAll("p")[1] as Element;
    expectExact(second);
    expect(shortSelector(second, ["data-testid"])).toBeNull();
  });

  test("L5: control names that hide form properties don't matter", () => {
    const names = [
      "id",
      "parentNode",
      "parentElement",
      "children",
      "localName",
      "namespaceURI",
      "getAttribute",
      "getRootNode",
      "ownerDocument",
      "querySelectorAll",
    ];
    const target = render(
      `<form></form><form id=target>${names.map((n) => `<input name="${n}">`).join("")}</form>`,
    );
    expectExact(target);
    expect(shortSelector(target, ["data-testid"])).toBe("#target");
    expectExact(document.querySelectorAll("input")[3] as Element);
  });

  test("L2: quirks mode matches IDs without case, so a near-duplicate is not unique", () => {
    const doc = addFrame("<p id=Total></p><p id=total></p>");
    expect(doc.compatMode).toBe("BackCompat");
    const second = doc.querySelectorAll("p")[1] as Element;
    expectExact(second, doc);
    expect(shortSelector(second, ["data-testid"])).toBeNull();
  });
});

describe("S2 shortSelector", () => {
  test("S2: prefers a test attribute over an id", () => {
    const target = render('<b id=target data-testid="order-total"></b>');
    expect(shortSelector(target, ["data-testid"])).toBe('[data-testid="order-total"]');
  });

  test("S2: uses the configured attributes in order", () => {
    const target = render("<b id=target data-qa=one data-cy=two></b>");
    expect(shortSelector(target, ["data-cy", "data-qa"])).toBe('[data-cy="two"]');
  });

  test("S2: skips a test attribute that isn't unique", () => {
    const target = render("<b id=target data-testid=row></b><b data-testid=row></b>");
    expect(shortSelector(target, ["data-testid"])).toBe("#target");
  });

  test("S2 P3: does not use test attributes in private areas", () => {
    const target = render(
      "<div data-wrongclick-private><b id=target data-testid=secret></b></div>",
    );
    expect(shortSelector(target, ["data-testid"])).toBe("#target");
  });

  test.each(["1st", "a.b:c", 'say "hi"', "back\\slash", "line\nbreak", "é 日本", "-", "a]b"])(
    "S3: escapes %j in IDs and attribute values",
    (value) => {
      const target = render("<b id=target></b>");
      target.id = value;
      expect(document.querySelector(shortSelector(target, []) ?? "")).toBe(target);
      target.setAttribute("data-testid", value);
      const selector = shortSelector(target, ["data-testid"]);
      expect(selector).toContain("data-testid");
      expect(document.querySelector(selector ?? "")).toBe(target);
    },
  );
});

describe("S1 generated pages", () => {
  test("S1: every element of a messy page gets a selector that matches only itself", () => {
    const svg = "http://www.w3.org/2000/svg";
    const names = ["div", "a", "lineargradient", "o:p", "form"];
    // A fixed sequence keeps the page the same on every run.
    let seed = 7;
    const next = (max: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % max;
    };
    const parents: Element[] = [render("<div id=target></div>")];
    for (let i = 0; i < 300; i++) {
      const name = names[next(names.length)] as string;
      const svgName = name === "lineargradient" ? "linearGradient" : name;
      const child =
        next(3) === 0 ? document.createElementNS(svg, svgName) : document.createElement(name);
      parents[next(parents.length)]?.append(child);
      parents.push(child);
    }
    for (const element of document.querySelectorAll("*")) expectExact(element);
  });
});

describe("S5 shadow DOM", () => {
  test("S5: is null outside shadow DOM", () => {
    expect(shadowPath(render("<b id=target></b>"))).toBeNull();
  });

  test("S5: lists one selector per root, outermost first", () => {
    const outerHost = render("<div></div><div id=target></div>");
    const outer = addShadow(outerHost, "<section><span id=host></span></section>");
    const inner = addShadow(byId("host", outer), "<b id=deep></b>");
    const deep = byId("deep", inner);

    const path = shadowPath(deep) ?? [];
    expect(path).toEqual(["html > body > div:nth-of-type(2)", "section > span"]);
    let root: Document | ShadowRoot = document;
    for (const selector of path) root = root.querySelector(selector)?.shadowRoot as ShadowRoot;
    expect(root.querySelector(buildSelector(deep))).toBe(deep);
  });

  test("S1 S5: tells apart a top-level element and a nested one with the same path", () => {
    const root = addShadow(
      render("<div id=target></div>"),
      "<div><div><span></span></div><span id=right></span></div>",
    );
    expect(expectExact(byId("right", root), root)).toBe("div:not(* > *) > span");
  });
});

describe("S6 getSelector", () => {
  test("S6: the host can replace the algorithm", () => {
    const target = render("<b id=target></b>");
    const options = resolveCapture({ getSelector: (element) => `custom-${element.id}` });
    expect(selectorFor(target, options)).toBe("custom-target");
  });

  test.each([
    [
      "throws",
      () => {
        throw new Error("host bug");
      },
    ],
    ["returns nothing", () => undefined as unknown as string],
  ])("S6: falls back to the built-in one with a warning when it %s", (_name, getSelector) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const target = render("<b id=target></b>");
    expect(selectorFor(target, resolveCapture({ getSelector }))).toBe("html > body > b");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
