# Wrongclick: Requirements

A small, framework-agnostic browser module. A user right-clicks any element on a page, picks a report type (bug, suggestion, feature request or note), writes a message and submits it. The module sends a JSON payload to a URL the host application configures.

The name: you right-click on whatever's wrong.

**Package name:** `wrongclick` on npm, with the script-tag global `Wrongclick`.

**License:** MIT. The copyright line in `LICENSE` is `Copyright (c) 2026 Nick Brogna`.

**Priority words:** *Must* is required for v1. *Should* is wanted in v1 but comes after every Must works. Items marked **[default]** were assumed, not specified by the project owner, and can be changed.

## 1. Context and goals

**Users:** internal staff and testers, logged in to privately hosted business applications.

**Host applications:** often old, with frames, outdated libraries and markup that predates current standards. Section 8.1 covers what that requires.

**Integrators:** average web developers, working in any framework or none.

**Goals**

1. A working integration takes one script or import and one `init()` call.
2. Reports identify the exact element, so a developer can find it without asking the reporter.
3. It never breaks, restyles or slows down the host application.
4. Common customizations need configuration only, not a fork.

**Not in v1:** screenshots, console or network capture, file attachments, a backend or report viewer, framework-specific wrappers, touch long-press, offline queueing, spam protection, selecting elements inside third-party frames that don't load the module.

## 2. Triggering

| ID | Requirement |
|---|---|
| T1 | Must support three modes: `modifier`, `always` and `picker`. |
| T2 | **`modifier` (default):** Alt/Option + right-click opens the feedback menu. A plain right-click is untouched. |
| T3 | **`always`:** right-click opens the feedback menu. Holding the modifier gives the native menu. |
| T4 | **`picker`:** nothing happens on right-click. The host calls `startPicker()`, the user sees elements highlighted on hover, and a click selects one without activating it. Esc cancels. |
| T5 | `startPicker()` and `openFor(element)` must work in every mode, so a host can add its own button or keyboard shortcut. |
| T6 | The modifier must be configurable: `alt`, `ctrl` or `shift`. |
| T7 | When the module handles a right-click, the host's own context menu must not open too. When it doesn't, the event must pass through unchanged. |
| T8 | `shouldTrigger(event, element)` should let the host exclude areas of the page. The host cannot see inside a cross-origin frame, so `connectFrame()` accepts its own `shouldTrigger` for that frame. |

**Why Alt is the default**

- Firefox reserves Shift + right-click for forcing the native menu, so a page cannot rely on it.
- On macOS, Ctrl + click *is* a right-click, so a Ctrl modifier would fire on ordinary use.
- Known risk: some Linux window managers intercept Alt + click. Document this and the `modifier` option.

## 3. Menu and form

| ID | Requirement |
|---|---|
| U1 | The menu must list the configured report types and stay fully inside the viewport. |
| U2 | Default types: Bug report, Suggestion, Feature request, Note. The host can rename, remove, reorder or add types. |
| U3 | Choosing a type opens a form with the type, a short description of the selected element, a required message box, Submit and Cancel. |
| U4 | The selected element must be highlighted while the menu or form is open, without changing the element's own styles or attributes. |
| U5 | Submit must be disabled while sending, so a double-click cannot send twice. |
| U6 | Success shows a brief confirmation. Failure shows a clear error, **keeps the user's text** and offers a retry. |
| U7 | Closing a form that contains text must ask for confirmation. |
| U8 | Message limit: 5,000 characters, configurable. **[default]** |
| U9 | Every visible string must be overridable. English is built in. |
| U10 | Should support extra form fields, globally or per type: text, textarea, select and checkbox, each optionally required (for example, severity). A field is `{ id, label, type, required?, options? }`, where `options` is a list of `{ value, label }` for a select. Global fields come first, and an `id` may be used only once per form. |

**Accessibility (Must):** WCAG 2.2 AA. Full keyboard operation, correct menu and dialog roles, managed focus that returns to where it was, announced status messages, sufficient contrast, and support for reduced motion.

## 4. What is captured

Page and element data must be captured **when the user right-clicks**, not at submit, because single-page apps may change route or remove the element in between.

### 4.1 Selectors

| ID | Requirement |
|---|---|
| S1 | `selector`: the full CSS path from `html` to the element. It must match exactly that element at capture time. |
| S2 | `shortSelector`: the shortest unique selector the module can build easily, preferring test attributes (`data-testid` and a configurable list), then a unique `id`. Falls back to `selector`. Inside `[data-wrongclick-private]` it must not use test attributes, because P3 omits them. |
| S3 | IDs, classes and attribute values must be escaped correctly. |
| S4 | SVG elements must work. |
| S5 | For elements in open shadow roots, `shadowPath` lists one selector per root, outermost host first, and `selector` / `shortSelector` apply within the innermost root. Outside shadow DOM it is `null`. Inside a shadow root there is no `html` element to start from, so `selector` starts at the root's top-level element, written as `tag:not(* > *)` when the path would otherwise be ambiguous. |
| S6 | `getSelector(element)` should let the host replace the `selector` algorithm. |

### 4.2 Element details

Tag name, visible text (whitespace collapsed, 200 characters maximum), selected attributes, and position and size. `text` is `null` when it is withheld (private, a form value, or turned off with `captureText`), and `""` when the element has no text.

### 4.3 Form values

Form values often explain a bug, but can also be confidential. The host decides what is captured.

| ID | Requirement |
|---|---|
| V1 | `capture.formValues` must accept `"off"` (default **[default]**), `"marked"`, `"all"`, or a function `(control) => boolean`. |
| V2 | `"marked"` captures only controls on or inside `[data-wrongclick-capture]`. `"all"` captures every control in scope except those V5 excludes. The mark does not carry into frames: a frame's controls must be marked in the frame itself. Controls inside a shadow root are captured only when the selected element is in that same root. |
| V3 | `capture.formValuesScope` must accept `"element"` (default) or `"form"`. `"element"` covers the selected element and any controls inside it. `"form"` also covers the rest of its owning form, so selecting a Save button can report the whole form. |
| V4 | Must support inputs, textareas, selects (including multiple), checkboxes, radio buttons and editable regions. Report current state, not initial attributes. Submit, reset, button and image inputs are not form values, because their value is a caption. |
| V5 | Must **never** capture, whatever the setting: password, hidden and file inputs; controls whose `autocomplete` marks a password, one-time code or payment card detail; anything inside `[data-wrongclick-private]`. |
| V6 | Limits: 50 controls and 500 characters per value, configurable. Cut values are flagged `truncated`. **[default]** |
| V7 | When values were captured, the form must let the user see them and leave them out before sending. |

### 4.4 Privacy

| ID | Requirement |
|---|---|
| P1 | Form values and the text of editable regions may appear only in `element.formValues`, under the rules in 4.3. They must not leak through element text or attributes (such as `value`), also when a parent element is selected. Element text therefore excludes the options of selects and datalists, and everything in a document with `designMode` on. For elements inside an editable region, `href`, `title` and `alt` are omitted too. |
| P2 | Attributes use an allowlist: `id`, `class`, `name`, `type`, `role`, `title`, `alt`, `href`, `aria-label` and the configured test attributes. The host can change it, but `value` is always excluded. |
| P3 | Text and attributes other than `id` and `class` must be omitted for anything inside `[data-wrongclick-private]`, also when a parent element is selected. It overrides `[data-wrongclick-capture]`. It also applies to same-origin frames inside the private area, whose `frame.title` is then `null`. |
| P4 | `captureText: false` must turn off element text capture entirely, including the `label` of captured form values. |
| P5 | `beforeSend` must be able to redact any part of the payload, including URLs. |
| P6 | The module must make no network request except the report itself. |

**Known limits to document:** custom widgets built from plain elements show their value as ordinary text, so V1 does not control them; use `data-wrongclick-private` or `captureText`. A password field that a "show password" button has switched to a text input is recognized only by its `autocomplete` value; mark such fields private. A form submitted with GET puts its values in the address, so they can appear in `page.url`, `page.referrer` or a frame's `url`; use `beforeSend` to redact them.

### 4.5 Iframes

What is possible depends on the frame:

| Frame | Behavior |
|---|---|
| Same origin | Works automatically from the top page, with no setup in the frame |
| Different origin, code you control | Works once the frame loads the module and calls `connectFrame()` |
| Different origin, code you don't control | Browsers block access. The iframe element itself can be selected in picker mode |

| ID | Requirement |
|---|---|
| F1 | Same-origin frames must work in every trigger mode, including nested frames, frames added later and frames that navigate. `frames.sameOrigin: false` turns this off. |
| F2 | The menu, form and highlight must appear in the page that called `init()`, correctly positioned and never clipped by the frame. L1 covers the exception for framesets. |
| F3 | The frame page calls `connectFrame({ parentOrigin })`. The parent lists permitted origins in `frames.allowedOrigins`. |
| F4 | Parent and frame must communicate by `postMessage`, each checking the other's exact origin and source window and the message shape. Wildcard origins are not allowed. |
| F5 | The endpoint, headers and context must stay in the parent and never be sent to a frame. |
| F6 | The frame's own `capture` settings must be applied inside the frame, before anything is sent to the parent. |
| F7 | If the parent does not answer, a connected frame must leave right-click untouched, never suppressing the native menu with nothing to replace it. The native menu has to be suppressed before the parent can reply, so if a connected parent stops responding without notice, one right-click may be lost. The frame must then disconnect and leave later right-clicks untouched. |
| F8 | One right-click must open one menu. If a same-origin frame has its own `init()` instance, that instance handles it and the outer one skips the frame. |
| F9 | `init()` must also work normally when the whole application runs inside someone else's iframe. |
| F10 | The payload must identify the frame (see `frame` in section 5). `page` always describes the page that called `init()`. |
| F11 | Selectors, `rect` and the uniqueness check (S1) are relative to the document containing the element. |
| F12 | `destroy()` must also clean up every frame it attached to. |
| F13 | Should support connected cross-origin frames nested more than one level deep. `connectFrame()` accepts `allowedOrigins`, listing the origins that frame accepts as its own children. |

**Implementation notes, to validate early:**

- Elements from another frame fail `instanceof HTMLElement`, because each frame has its own globals. Use `nodeType`, `localName` or the element's own window.
- Pointer events inside a frame use that frame's coordinates. Convert through every ancestor frame, including its border and padding. CSS-scaled frames should be handled too.
- Sandboxed frames without `allow-same-origin` have an opaque origin. Treat them as frames you don't control.

## 5. Payload

`POST` with `Content-Type: application/json`:

```json
{
  "schemaVersion": 1,
  "reportId": "3f0c1f6e-8d0b-4a55-9a53-0f6f6a5f7c11",
  "type": "bug",
  "message": "The total doesn't update when I change the quantity.",
  "fields": { "severity": "high" },
  "capturedAt": "2026-12-22T04:08:00.000Z",
  "submittedAt": "2026-12-22T04:08:41.000Z",
  "page": {
    "url": "https://erp.example.internal/orders/1042?tab=items#total",
    "title": "Order 1042",
    "referrer": ""
  },
  "frame": null,
  "element": {
    "selector": "html > body > main > section:nth-of-type(2) > span:nth-of-type(1)",
    "shortSelector": "[data-testid=\"order-total\"]",
    "shadowPath": null,
    "tag": "span",
    "text": "$240.00",
    "attributes": { "class": "total", "data-testid": "order-total" },
    "rect": { "x": 812, "y": 430, "width": 96, "height": 24 },
    "formValues": null
  },
  "client": {
    "userAgent": "…",
    "language": "en-US",
    "timeZone": "America/Denver",
    "viewport": { "width": 1440, "height": 900 },
    "scroll": { "x": 0, "y": 320 },
    "devicePixelRatio": 2
  },
  "context": { "userId": "u_123", "userName": "Sam Lee", "appVersion": "4.2.0" }
}
```

For an element in an iframe, `frame` is filled in. With form values captured, so is `element.formValues`:

```json
{
  "frame": {
    "path": [
      { "selector": "html > body > main > iframe", "shadowPath": null, "url": "https://erp.example.internal/widgets/quantity" }
    ],
    "url": "https://erp.example.internal/widgets/quantity",
    "title": "Quantity editor",
    "crossOrigin": false
  },
  "element": {
    "formValues": [
      { "selector": "html > body > form > input:nth-of-type(1)", "name": "qty", "label": "Quantity", "type": "number", "value": "12", "truncated": false },
      { "selector": "html > body > form > input:nth-of-type(2)", "name": "rush", "label": "Rush order", "type": "checkbox", "value": "on", "checked": true, "truncated": false }
    ]
  }
}
```

- `frame.path` lists each iframe from the outermost in: the selector of the iframe element in its parent document, and the URL of the page it contains. Each entry also has a `shadowPath`, with the same meaning as in S5, for an iframe that is itself inside an open shadow root. It is normally `null`. `frame.url` is the innermost one.
- `formValues` is `null` when capture is off or the user left values out, and `[]` when it is on but nothing qualified. A multiple select reports `value` as an array. A control's `label` is `null` when it has none, when the label is private, or when `captureText` is `false`.
- `context` holds the host's custom data. It is nested so custom names never collide with built-in ones.
- `fields` holds answers to extra form fields, by field `id`: `true` or `false` for a checkbox, a string for the others. Unanswered fields are included, as `""` or `false`.
- `rect` is in CSS pixels, relative to the viewport of the document containing the element. `client.viewport` and `client.scroll` describe the page that called `init()`.
- `reportId` stays the same across retries of one report, so the server can discard duplicates.
- `schemaVersion` changes only on breaking payload changes.
- The package must include TypeScript types and a JSON Schema for the payload.

## 6. Sending and authentication

| ID | Requirement |
|---|---|
| N1 | `endpoint` is required unless `transport` is set, and may be absolute or relative. |
| N2 | `headers` must accept an object or a sync/async function, called on every attempt so short-lived tokens stay fresh. |
| N3 | `credentials` must map to the `fetch` option of the same name. Default `same-origin`, so existing session cookies work. |
| N4 | `context` must accept an object or a sync/async function, evaluated at submit. If it throws, send the report with an empty `context` and log a warning. |
| N5 | If `headers` throws, treat the submission as failed. |
| N6 | Any 2xx response is success; the body is ignored. |
| N7 | Redirects must count as failure. Otherwise an expired session that redirects to a login page returns 200 and looks like success. |
| N8 | Timeout: 15 seconds, configurable. **[default]** It covers the whole attempt, including the `context`, `headers` and `beforeSend` callbacks. |
| N9 | No automatic retries. The user retries from the form. **[default]** |
| N10 | `transport(payload, { signal })` must let the host replace `fetch` completely. It resolves on success and rejects on failure. |

**The documentation must explain:**

- Anything in browser code is visible to users. Use the session cookie or a short-lived user token, never a shared secret API key.
- `context.userId` comes from the browser and can be forged. The server should take identity from the authenticated session.
- Cross-origin endpoints need CORS, including the `OPTIONS` preflight. Cookie authentication may need a CSRF token, sent through `headers`.
- Report content is untrusted input. Escape it wherever it is displayed.

## 7. Public API

```ts
import { init } from "wrongclick";

const wrongclick = init({
  endpoint: "/api/feedback",
  headers: async () => ({ Authorization: `Bearer ${await getToken()}` }),
  context: () => ({ userId: user.id, userName: user.name }),
});
```

In a cross-origin frame you control:

```ts
import { connectFrame } from "wrongclick";

connectFrame({ parentOrigin: "https://erp.example.internal" });
```

By script tag:

```html
<script src="/assets/wrongclick.min.js"></script>
<script>
  Wrongclick.init({ endpoint: "/api/feedback" });
</script>
```

### Options

| Option | Default |
|---|---|
| `endpoint` | required unless `transport` is set |
| `headers`, `credentials`, `timeoutMs`, `transport` | none, `same-origin`, `15000`, `fetch` |
| `context` | `{}` |
| `trigger` | `{ mode: "modifier", modifier: "alt" }` |
| `shouldTrigger` | none |
| `types` | the four in U2, each `{ id, label, fields? }` |
| `fields` | `[]` |
| `maxMessageLength` | `5000` |
| `capture` | `{ captureText: true, attributes: [...], testAttributes: ["data-testid"], formValues: "off", formValuesScope: "element", maxFormControls: 50, maxValueLength: 500, getSelector }` |
| `frames` | `{ sameOrigin: true, allowedOrigins: [] }` |
| `labels` | English |
| `theme` | `"auto"` (also `"light"`, `"dark"`) |
| `beforeSend(payload)` | none; may be async; returns the payload, or `false` to cancel |
| `onSuccess(payload)`, `onError(error, payload)` | none |

### Instance methods

`openFor(element)`, `startPicker()`, `setContext(context)`, `enable()`, `disable()`, `destroy()`.

`connectFrame({ parentOrigin, capture, shouldTrigger, allowedOrigins })` returns an object with `destroy()`.

### Behavior

- If `beforeSend` returns `false`, nothing is sent, and the form stays open with a "not sent" message and the user's text. If it throws, or returns anything that is not a payload, the submission fails and nothing is sent.
- Invalid configuration must throw from `init()` with a message naming the option and the fix.
- After `init()`, errors inside the module or in host callbacks must never reach the host as uncaught errors.
- Calling `init()` twice must not create two menus: warn and replace the first instance.
- `destroy()` must remove every listener and DOM node.
- Importing the package on a server (SSR) must not touch `window` or `document`.

## 8. Isolation and theming

| ID | Requirement |
|---|---|
| I1 | The UI must live in a shadow root, so host and module styles don't affect each other. |
| I2 | It must work under a strict Content Security Policy with no `unsafe-inline` or `unsafe-eval`. Only `connect-src` for the endpoint may be needed. |
| I3 | It must be usable when the host has a modal open, including a native `<dialog>` opened with `showModal()` and libraries that trap focus. |
| I4 | Clicks and typing in the module's UI must not trigger the host's bubble-phase handlers, such as click-outside or keyboard shortcuts. |
| I5 | Colors, font and radius must be themeable with documented CSS custom properties (`--wrongclick-*`). |
| I6 | Main UI parts should be exposed with `::part()`. |

**Implementation notes, to validate early:**

- An open `showModal()` dialog makes the rest of the page inert, so a high z-index is not enough. Using the module's own modal `<dialog>` for both menu and form should solve this.
- Constructable stylesheets (`adoptedStyleSheets`) avoid the inline-style CSP restriction.

### 8.1 Legacy host pages

| ID | Requirement |
|---|---|
| L1 | `<frameset>` pages must work, treating each `<frame>` like an iframe. A frameset page has nowhere to display UI, so when `init()` runs there, the menu, form and highlight appear in the frame containing the selected element. If that frame is too small for the form, or is cross-origin (F5 keeps the settings out of it), they appear in the largest same-origin frame instead, without the highlight. |
| L2 | Must work in quirks mode (pages with no or an old doctype). |
| L3 | Must work when old libraries have altered built-in prototypes. For example, early Prototype.js versions add `Array.prototype.toJSON`, which makes `JSON.stringify` turn arrays into strings. The payload must still be correct. |
| L4 | Must work over plain HTTP, where browsers disable some APIs. For example, `crypto.randomUUID()` is missing, so `reportId` needs another source such as `crypto.getRandomValues()`. |
| L5 | Selectors must be correct when IDs are duplicated, and when a form control's name hides a form property (`<input name="id">` makes `form.id` return the input). |
| L6 | The trigger must work on pages that block right-click, such as `<body oncontextmenu="return false">`. |
| L7 | Frames that use `document.domain`, or that otherwise refuse access, must be handled without errors. Treat an inaccessible frame as cross-origin. |
| L8 | Must keep working after a frame's content is rewritten with `document.open()` / `document.write()`. |
| L9 | The script-tag build must contain only ASCII characters, so pages in older encodings load it correctly. Reports are always sent as UTF-8. |
| L10 | The script-tag build must add only its one global, and work beside AMD loaders such as RequireJS and any version of jQuery. |

**Known limits to document:**

- Internet Explorer, and Microsoft Edge's Internet Explorer mode, are not supported. `init()` cannot run there; the script must not affect the rest of the page beyond a console error.
- Windows opened with `window.open()` are separate pages. Each needs its own `init()`.

## 9. Compatibility and packaging

- **Browsers:** the latest two major versions of Chrome, Edge, Firefox and Safari on desktop, plus the current Firefox ESR. **[default]**
- **Written in** TypeScript, with zero runtime dependencies.
- **Outputs:** ES module, minified script-tag build exposing `Wrongclick`, type declarations and source maps.
- **Size:** script-tag build at most 20 kB gzipped, enforced in CI. **[default]**
- **Self-hosted:** no CDN, external font or remote asset, so it works on private networks.
- **Versioning:** semver, starting at 0.x.

**Known limits to document:**

- Content of cross-origin frames that don't load the module can't be selected.
- Elements in closed shadow roots resolve to their host element.
- Browsers may not fire events on disabled controls. Picker mode must handle these.
- Firefox reserves Shift + right-click, so `modifier: "shift"` does not work there.
- Picker mode needs a pointer. For keyboard users, the host can offer a shortcut that calls `openFor(element)`.

## 10. Testing

- **Unit tests:** selectors, form value and privacy rules, frame message validation, payload construction, configuration validation.
- **Browser tests** in Chromium, Firefox and WebKit: all trigger modes and the full submit flow.
- **Automated accessibility checks** on the menu and the form.
- **Fixture pages:** plain HTML, a single-page app with route changes, hostile global CSS, strict CSP, native modal dialog, focus-trapping modal, open shadow DOM, SVG, a form with every control type, and iframes: same-origin, nested, dynamically added, navigating, connected cross-origin (served from a second port) and unconnected cross-origin.
- **Legacy fixture pages:** a frameset, a quirks-mode page, a page with an altered `Array.prototype.toJSON`, a page served over plain HTTP from a non-localhost name, a page that blocks right-click, duplicate IDs with clobbered form properties, a frame rewritten with `document.write()`, and a page in Windows-1252 encoding.
- **Manual check before release:** real Safari on macOS, since WebKit test builds are not identical to Safari, and Alt + right-click on Windows, macOS and Linux.

## 11. Deliverables

1. The library source and build.
2. A demo page with a local mock endpoint that displays received payloads.
3. A README: quick start for script tag and npm, all options, authentication recipes (cookie, bearer token, CSRF), iframe setup, form value capture, theming, privacy, a server example and known limits.
4. Open source project files: `LICENSE` (MIT), `CONTRIBUTING.md`, `SECURITY.md`, a changelog and a CI configuration.

## 12. Acceptance criteria for v1

1. A developer following only the README gets a report into the mock endpoint in under 10 minutes, by script tag and by npm.
2. In every fixture, Alt + right-click selects the intended element, and `querySelector(selector)` in the element's own document returns that same element (or the equivalent walk through `frame.path` and `shadowPath`).
3. A plain right-click in the default mode behaves exactly as it does without the module.
4. With form value capture off, no typed value appears in the automatically captured data. With it on, only permitted controls appear. Password fields and anything marked private never appear in any configuration, including when a parent is selected.
5. A server error, a timeout, a network failure and a redirect to a login page all show an error and keep the message. Retrying sends the same `reportId`.
6. The whole flow after opening works by keyboard alone.
7. No CSP violations on the strict-CSP fixture.
8. After `destroy()`, no listeners or DOM nodes remain, in the page or its frames.
9. The full flow works from same-origin, nested same-origin and connected cross-origin frames. Messages from origins not on the list are ignored, and an unconnected frame keeps its native menu.
10. All tests pass in the three browser engines, and the size limit is met.

## 13. Decisions still open

None of these block development.

| Question | Assumed for now |
|---|---|
| When to publish to npm | When Nick pushes a version tag. GitHub Actions stages the release, and Nick approves it on npm |
| Is Alt + right-click free in the target apps and on staff machines? | Yes |
| Do any target apps use `<frameset>`? | Possibly, so L1 is required |
