import { describe, expect, test } from "vitest";
import { captureElement } from "../../src/capture/element";
import { type CaptureOptions, resolveCapture } from "../../src/capture/options";
import { addFrame, addShadow, byId, render } from "./dom";

function capture(element: Element, options: CaptureOptions = {}) {
  return captureElement(element, resolveCapture(options));
}
const textOf = (element: Element, options?: CaptureOptions) => capture(element, options).text;

describe("4.2 element text", () => {
  test("4.2: collapses whitespace and separates blocks", () => {
    const target = render(
      "<div id=target> Total:\n <b>$2</b>40 <p>one</p><p>two<br>three</p></div>",
    );
    expect(textOf(target)).toBe("Total: $240 one two three");
  });

  test("4.2: is cut at 200 characters without splitting an emoji", () => {
    const target = render("<p id=target></p>");
    target.textContent = `${"a".repeat(199)}😀 more`;
    expect(textOf(target)).toBe("a".repeat(199));
  });

  test("4.2: skips what the user can't see", () => {
    const target = render(
      `<div id=target>seen<i style="display:none">no</i><i style="visibility:hidden">no
        <b style="visibility:visible">shown</b></i><script>no()</script><style>no{}</style></div>`,
    );
    expect(textOf(target)).toBe("seen shown");
  });

  test("4.2: includes text drawn by open shadow roots, in display order", () => {
    const target = render("<div id=target>slotted</div>");
    addShadow(target, "<b>before </b><slot></slot><b> after</b>");
    expect(textOf(target)).toBe("before slotted after");
  });

  test("P4: captureText false turns it off", () => {
    expect(textOf(render("<p id=target>text</p>"), { captureText: false })).toBeNull();
  });
});

describe("P1 text never contains form values", () => {
  test("P1: leaves out controls and editable regions when a parent is selected", () => {
    const target = render(
      `<div id=target>shown <textarea>SECRET</textarea><select><option>SECRET</option></select>
        <input value=SECRET><datalist><option>SECRET</option></datalist>
        <div contenteditable>SECRET<i contenteditable=false>SECRET</i></div>
        <div contenteditable=PLAINTEXT-ONLY>SECRET</div><div contenteditable=false>fixed</div></div>`,
    );
    expect(textOf(target)).toBe("shown fixed");
  });

  test.each([
    ["an editable region", "<div contenteditable id=target>SECRET</div>"],
    ["something inside one", "<div contenteditable><p><b id=target>SECRET</b></p></div>"],
    ["a textarea", "<textarea id=target>SECRET</textarea>"],
    ["an option", "<select multiple><option id=target>SECRET</option></select>"],
  ])("P1: is null for %s", (_name, html) => {
    expect(textOf(render(html))).toBeNull();
  });

  test("P1: is null for everything in a designMode document", () => {
    const doc = addFrame("<!doctype html><p id=target>SECRET</p>");
    doc.designMode = "on";
    expect(textOf(byId("target", doc))).toBeNull();
    expect(textOf(doc.documentElement)).toBeNull();
  });
});

describe("P2 attributes", () => {
  test("P2: only takes the allowlist and the test attributes", () => {
    const target = render(
      `<a id=target class="x y" href="/a?b=1" title=t onclick="x()" data-testid=link data-other=no></a>`,
    );
    expect(capture(target).attributes).toEqual({
      id: "target",
      class: "x y",
      href: "/a?b=1",
      title: "t",
      "data-testid": "link",
    });
  });

  test("P2: the host can change the list, but never add value", () => {
    const target = render("<input id=target value=SECRET data-row=7>");
    const options = { attributes: ["data-row", "value", "VALUE"], testAttributes: ["value"] };
    expect(capture(target, options).attributes).toEqual({ "data-row": "7" });
    expect(JSON.stringify(capture(target, options))).not.toContain("SECRET");
  });

  test("P1: leaves out what a user typed into an editable region", () => {
    const target = render(
      "<div contenteditable title=host><a id=target class=c href=SECRET title=SECRET alt=SECRET></a></div>",
    );
    expect(capture(target).attributes).toEqual({ id: "target", class: "c" });
    expect(capture(target.parentElement as Element).attributes).toEqual({ title: "host" });
  });

  test("L5: reads attributes of a form whose controls hide them", () => {
    const target = render(
      "<form id=target class=f><input name=id><input name=getAttribute><input name=childNodes></form>",
    );
    expect(capture(target).attributes).toEqual({ id: "target", class: "f" });
  });
});

describe("P3 private areas", () => {
  const PRIVATE = "data-wrongclick-private";

  test("P3: a parent's text leaves the private part out", () => {
    const target = render(`<div id=target>public <p ${PRIVATE}>SECRET</p></div>`);
    expect(textOf(target)).toBe("public");
  });

  test("P3: keeps only id and class inside a private area", () => {
    const target = render(
      `<div ${PRIVATE}><a id=target class=c title=SECRET data-testid=SECRET>SECRET</a></div>`,
    );
    const element = capture(target);
    expect(element).toMatchObject({ text: null, attributes: { id: "target", class: "c" } });
    expect(JSON.stringify(element)).not.toContain("SECRET");
  });

  test("P3: applies through a shadow root", () => {
    const host = render(`<div ${PRIVATE}><span id=target></span></div>`);
    const root = addShadow(host, "<b id=inner title=SECRET>SECRET</b>");
    expect(JSON.stringify(capture(byId("inner", root)))).not.toContain("SECRET");
  });

  test("P3: applies to content slotted into a private part", () => {
    const host = render("<div id=target><b id=slotted title=SECRET>SECRET</b></div>");
    addShadow(host, `<section ${PRIVATE}><slot></slot></section>`);
    expect(JSON.stringify(capture(byId("slotted")))).not.toContain("SECRET");
    expect(JSON.stringify(capture(host))).not.toContain("SECRET");
  });

  test("P3: applies inside a frame that is in a private area", () => {
    const area = render(`<div id=target ${PRIVATE}></div>`);
    const doc = addFrame("<!doctype html><p id=inner title=SECRET>SECRET</p>", area);
    expect(JSON.stringify(capture(byId("inner", doc)))).not.toContain("SECRET");
  });
});

test("S2 S6: shortSelector falls back to selector, also when the host replaced it", () => {
  const target = render("<p id=target></p>");
  target.removeAttribute("id");
  expect(capture(target).shortSelector).toBe("html > body > p");
  expect(capture(target, { getSelector: () => "custom" }).shortSelector).toBe("custom");
});

test("4.2: reports the tag and the position in the element's own viewport", () => {
  const target = render(
    `<p id=target style="position:fixed;margin:0;left:10.129px;top:20px;width:30px;height:40px"></p>`,
  );
  const { tag, rect } = capture(target);
  expect(tag).toBe("p");
  expect(rect.x).toBeCloseTo(10.13, 1);
  expect(rect).toMatchObject({ y: 20, width: 30, height: 40 });
});
