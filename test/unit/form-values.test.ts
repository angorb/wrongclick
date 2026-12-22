import { describe, expect, test, vi } from "vitest";
import { captureFormValues } from "../../src/capture/form-values";
import { type CaptureOptions, resolveCapture } from "../../src/capture/options";
import { addFrame, addShadow, byId, render } from "./dom";

function capture(element: Element, options: CaptureOptions = { formValues: "all" }) {
  return captureFormValues(element, resolveCapture(options));
}
const namesOf = (element: Element, options?: CaptureOptions) =>
  capture(element, options)?.map((control) => control.name);

describe("V1 V2 which controls", () => {
  const html = `<div id=target><input name=a><p data-wrongclick-capture><input name=b></p>
    <input name=c data-wrongclick-capture></div>`;

  test("V1: is off by default, which gives null", () => {
    expect(capture(render(html), {})).toBeNull();
  });

  test("V2: marked takes only marked controls", () => {
    expect(namesOf(render(html), { formValues: "marked" })).toEqual(["b", "c"]);
  });

  test("V2: all takes every control", () => {
    expect(namesOf(render(html))).toEqual(["a", "b", "c"]);
  });

  test("V1: a function decides per control", () => {
    const formValues = (control: Element) => control.getAttribute("name") !== "b";
    expect(namesOf(render(html), { formValues })).toEqual(["a", "c"]);
  });

  test("V1: a function that throws means no, with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const formValues = () => {
      throw new Error("host bug");
    };
    expect(capture(render("<input id=target>"), { formValues })).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  test("section 5: is an empty list when nothing qualified", () => {
    expect(capture(render("<p id=target></p>"))).toEqual([]);
  });
});

describe("V3 scope", () => {
  const html = `<form><input name=a><button id=target></button><div id=box><input name=b></div></form>
    <input name=outside>`;

  test("V3: element covers the element and what is inside it", () => {
    render(html);
    expect(namesOf(byId("target"))).toEqual([]);
    expect(namesOf(byId("box"))).toEqual(["b"]);
  });

  test("V3: form also covers the rest of the owning form", () => {
    const options: CaptureOptions = { formValues: "all", formValuesScope: "form" };
    render(html);
    expect(namesOf(byId("target"), options)).toEqual(["a", "b"]);
    expect(namesOf(byId("box"), options)).toEqual(["a", "b"]);
  });

  test("V3: finds the form of a button that is outside it", () => {
    render(`<input name=z form=f><form id=f><input name=a><div contenteditable>x</div></form>
      <button id=target form=f></button>`);
    const controls = capture(byId("target"), { formValues: "all", formValuesScope: "form" });
    expect(controls?.map((control) => control.type)).toEqual(["text", "text", "contenteditable"]);
  });

  test("L5: works when control names hide form properties", () => {
    render(`<form><input name=elements><input name=querySelectorAll><input name=ownerDocument>
      <button id=target></button></form>`);
    const options: CaptureOptions = { formValues: "all", formValuesScope: "form" };
    expect(namesOf(byId("target"), options)).toHaveLength(3);
  });

  test("V3: an option stands for its select, and part of an editable region for the region", () => {
    expect(
      namesOf(render("<select name=s multiple><option id=target selected>x</option></select>")),
    ).toEqual(["s"]);
    const inner = render("<div contenteditable>one <b id=target>two</b></div>");
    expect(capture(inner)?.[0]?.value).toBe("one two");
  });
});

describe("V4 control types and current state", () => {
  test("V4: reports the current value, not the initial attribute", () => {
    const input = render("<input id=target name=qty type=number value=1>") as HTMLInputElement;
    input.value = "12";
    expect(capture(input)).toEqual([
      {
        selector: "html > body > input",
        name: "qty",
        label: null,
        type: "number",
        value: "12",
        truncated: false,
      },
    ]);
  });

  test("V4: checkboxes and radio buttons report checked", () => {
    const target = render(`<div id=target><input type=checkbox name=rush>
      <input type=radio name=size value=s><input type=radio name=size value=m></div>`);
    for (const input of target.querySelectorAll("input")) input.checked = input.value !== "s";
    expect(capture(target)).toMatchObject([
      { type: "checkbox", value: "on", checked: true },
      { type: "radio", value: "s", checked: false },
      { type: "radio", value: "m", checked: true },
    ]);
  });

  test("V4: textareas and selects", () => {
    const target = render(`<div id=target><textarea>old</textarea>
      <select><option value=1>One<option value=2 selected>Two</select>
      <select multiple><option selected>a<option>b<option selected>c</select></div>`);
    (target.querySelector("textarea") as HTMLTextAreaElement).value = "new";
    expect(capture(target)).toMatchObject([
      { type: "textarea", value: "new" },
      { type: "select-one", value: "2" },
      { type: "select-multiple", value: ["a", "c"] },
    ]);
  });

  test("V4: editable regions keep their line breaks and are listed once", () => {
    const target = render(
      `<div id=target contenteditable><p>one  1</p><p>two</p><b contenteditable>x</b></div>`,
    );
    expect(capture(target)).toMatchObject([{ type: "contenteditable", value: "one 1\ntwo\nx" }]);
  });

  test("V4: a designMode document is one editable region", () => {
    const doc = addFrame("<!doctype html><p id=target>one</p><p>two</p>");
    doc.designMode = "on";
    expect(capture(byId("target", doc))).toMatchObject([
      { selector: "html > body", type: "contenteditable", value: "one\ntwo" },
    ]);
    expect(capture(doc.documentElement)).toHaveLength(1);
  });

  test("V4: buttons are not values", () => {
    const target = render(`<div id=target><input type=submit value=Save><input type=button>
      <input type=reset><input type=image alt=x><button value=x></button></div>`);
    expect(capture(target)).toEqual([]);
  });

  test("V4: works for controls in a frame", () => {
    const doc = addFrame("<!doctype html><input id=target name=qty value=3>");
    expect(capture(byId("target", doc))).toMatchObject([{ name: "qty", value: "3" }]);
  });
});

describe("V5 never captured", () => {
  const FORBIDDEN = [
    ["password", "<input type=password value=SECRET>"],
    ["hidden", "<input type=hidden value=SECRET>"],
    ["file", "<input type=file>"],
    ["current-password", "<input autocomplete=current-password value=SECRET>"],
    ["new-password in capitals", "<input autocomplete=NEW-PASSWORD value=SECRET>"],
    ["one-time code", "<input autocomplete=one-time-code value=SECRET>"],
    [
      "card number with a section",
      '<input autocomplete="section-a billing cc-number" value=SECRET>',
    ],
    ["card name", "<input autocomplete=cc-name value=SECRET>"],
    ["card expiry select", "<select autocomplete=cc-exp-month><option>SECRET</select>"],
    ["a one-time code textarea", "<textarea autocomplete=one-time-code>SECRET</textarea>"],
    ["a private input", "<input data-wrongclick-private value=SECRET>"],
    ["a private area", "<p data-wrongclick-private><input value=SECRET></p>"],
    [
      "a private area inside a marked one",
      "<p data-wrongclick-capture><b data-wrongclick-private><input value=SECRET></b></p>",
    ],
    [
      "a marked control inside a private area",
      "<p data-wrongclick-private><input data-wrongclick-capture value=SECRET></p>",
    ],
    ["a private option", "<select><option data-wrongclick-private>SECRET</select>"],
    [
      "an option in a private group",
      "<select><optgroup data-wrongclick-private><option>SECRET</optgroup></select>",
    ],
    ["a private editable region", "<p data-wrongclick-private contenteditable>SECRET</p>"],
  ] as const;

  test.each(FORBIDDEN)("V5: %s", (_name, html) => {
    const target = render(`<form><div id=target data-wrongclick-capture>${html}</div></form>`);
    for (const formValues of ["all", "marked", () => true] as const) {
      for (const formValuesScope of ["element", "form"] as const) {
        const selected = [target, target.firstElementChild as Element];
        for (const element of selected) {
          expect(capture(element, { formValues, formValuesScope })).toEqual([]);
        }
      }
    }
  });

  test("V5: the host's function isn't even asked about them", () => {
    const formValues = vi.fn(() => true);
    capture(render("<input id=target type=password value=SECRET>"), { formValues });
    expect(formValues).not.toHaveBeenCalled();
  });

  test("V5: leaves out the private part of an editable region", () => {
    const target = render(
      "<div id=target contenteditable>open <b data-wrongclick-private>SECRET</b></div>",
    );
    expect(capture(target)?.[0]?.value).toBe("open");
  });

  test("V5: applies inside a frame that is in a private area", () => {
    const area = render("<div id=target data-wrongclick-private></div>");
    const doc = addFrame("<!doctype html><input id=inner value=SECRET>", area);
    expect(capture(byId("inner", doc))).toEqual([]);
  });

  test("V5: applies to a control slotted into a private part", () => {
    const host = render("<div id=target><input value=SECRET></div>");
    addShadow(host, "<p data-wrongclick-private><slot></slot></p>");
    expect(capture(host)).toEqual([]);
  });
});

describe("V6 limits", () => {
  test("V6: 50 controls and 500 characters by default", () => {
    const target = render(`<div id=target>${"<input>".repeat(60)}</div>`);
    (target.firstElementChild as HTMLInputElement).value = "x".repeat(501);
    const controls = capture(target) ?? [];
    expect(controls).toHaveLength(50);
    expect(controls[0]).toMatchObject({ value: "x".repeat(500), truncated: true });
    expect(controls[1]).toMatchObject({ truncated: false });
  });

  test("V6: reads no further than the limit", () => {
    const formValues = vi.fn(() => true);
    capture(render("<div id=target><input><input><input></div>"), {
      formValues,
      maxFormControls: 1,
    });
    expect(formValues).toHaveBeenCalledOnce();
  });

  test("V6: are configurable and apply to every kind of value", () => {
    const target = render(`<div id=target><select multiple><option selected>abcd<option selected>ab
      </select><p contenteditable>abcd</p><input></div>`);
    const options: CaptureOptions = { formValues: "all", maxFormControls: 2, maxValueLength: 3 };
    expect(capture(target, options)).toMatchObject([
      { value: ["abc", "ab"], truncated: true },
      { value: "abc", truncated: true },
    ]);
  });
});

describe("labels", () => {
  test.each([
    ["for", "<label for=target>Quantity</label><input id=target>"],
    ["a wrapping label", "<label>Quantity <input id=target value=SECRET></label>"],
    ["aria-labelledby", "<b id=l>Quantity</b><input id=target aria-labelledby='missing l'>"],
    ["aria-label", "<input id=target aria-label=Quantity>"],
  ])("section 5: comes from %s", (_name, html) => {
    expect(capture(render(html))?.[0]?.label).toBe("Quantity");
  });

  test("P1: never contains a value", () => {
    const target = render(
      "<label>Color <select id=target><option>SECRET</select><b contenteditable>SECRET</b></label>",
    );
    expect(capture(target)?.[0]?.label).toBe("Color");
  });

  test("P3 P4: is null when private or when captureText is false", () => {
    const target = render(
      "<label for=target data-wrongclick-private>SECRET</label><input id=target>",
    );
    expect(capture(target)?.[0]?.label).toBeNull();
    const labelled = render("<input id=target aria-label=Quantity>");
    expect(capture(labelled, { formValues: "all", captureText: false })?.[0]?.label).toBeNull();
  });
});
