# Wrongclick

Right-click on whatever's wrong. Wrongclick lets the users of your web application report a bug, suggestion, feature request or note about any element on the page. It sends the report as JSON to a URL you choose.

<p align="center">
    <img width="480" alt="preview" src="https://github.com/user-attachments/assets/b243453c-3ac5-49e2-970a-ac9472e82d1c" alt="wrongclick bug report popup open on a product page, with the Yellow option highlighted and the message “Yellow is not yellow !!!”" />
</p>

- Hold Alt (Option on a Mac) and right-click an element, pick a type, write a message, submit.
- Every report identifies the exact element, also inside iframes and shadow DOM.
- Works in any framework or none, and in old applications: framesets, quirks mode, Prototype.js, plain HTTP.
- No dependencies, no external requests, about 16 kB gzipped.

There is no backend and no report viewer. You bring the endpoint.

**Contents:** [Quick start](#quick-start) · [Options](#options) · [Authentication](#authentication) · [Your server](#your-server) · [Triggers](#triggers) · [Extra fields](#extra-fields) · [Form values](#form-values) · [Privacy](#privacy) · [Iframes](#iframes) · [Theming](#theming) · [Texts](#texts) · [Methods](#methods) · [Known limits](#known-limits)

## Quick start

### With a script tag

Get `dist/wrongclick.min.js` from the npm package: run `npm pack wrongclick` and unpack the file it downloads. Or clone this repository and run `npm install` and `npm run build`. Copy the file to your application and add this to your page:

```html
<script src="/assets/wrongclick.min.js"></script>
<script>
  Wrongclick.init({ endpoint: "/api/feedback" });
</script>
```

If your Content Security Policy forbids inline scripts, put the `init()` call in your own script file.

### With npm

```bash
npm install wrongclick
```

```js
import { init } from "wrongclick";

init({ endpoint: "/api/feedback" });
```

Importing the package on a server is safe. Call `init()` only in the browser.

### Try it

Hold Alt and right-click something. Your endpoint gets a `POST` with a JSON body, and any 2xx answer counts as success. No endpoint yet? This one prints what it receives. Save it as `server.mjs`, put your page next to it as `index.html` with `wrongclick.min.js` in a folder `assets`, and run `node server.mjs`:

```js
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const files = {
  "/": ["index.html", "text/html"],
  "/assets/wrongclick.min.js": ["assets/wrongclick.min.js", "text/javascript"],
};

createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/api/feedback") {
    let body = "";
    for await (const chunk of request) body += chunk;
    console.log(JSON.parse(body));
    response.writeHead(204).end();
    return;
  }
  const [file, type] = files[request.url] ?? [];
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "Content-Type": type }).end(await readFile(file));
}).listen(3000, "127.0.0.1", () => console.log("http://localhost:3000"));
```

This repository also has a demo page that shows the reports: `npm install`, then `npm run demo`.

## Options

`init(options)` throws when an option is wrong, and the message names the option and the fix. After that, no error in Wrongclick or in your callbacks reaches your page. They are logged with `[wrongclick]` in front.

| Option | Default | What it does |
|---|---|---|
| `endpoint` | | Where reports go. Absolute, or relative to the page. Required unless you set `transport`. |
| `headers` | `{}` | Extra request headers: an object, or a (sync or async) function that returns one. Called on every attempt. |
| `credentials` | `"same-origin"` | `"omit"`, `"same-origin"` or `"include"`, as in `fetch()`. |
| `timeoutMs` | `15000` | How long one attempt may take, including your callbacks. |
| `transport` | `fetch` | `(payload, { signal }) => Promise`. Replaces the request completely. Resolve for success, reject for failure. |
| `context` | `{}` | Your own data, such as the user or app version: an object, or a function that returns one. Called on every attempt. |
| `trigger` | | See [Triggers](#triggers). |
| `shouldTrigger` | | `(event, element) => boolean`. Return `false` to leave a right-click alone. May run several times for one click. |
| `types` | the four below | The report types: a list of `{ id, label, fields }`. |
| `fields` | `[]` | See [Extra fields](#extra-fields). |
| `maxMessageLength` | `5000` | Limit for the message, in characters. |
| `capture` | | See [Form values](#form-values) and [Privacy](#privacy). |
| `frames` | | See [Iframes](#iframes). |
| `labels` | English | See [Texts](#texts). |
| `theme` | `"auto"` | `"auto"` follows the user's system. Or `"light"` or `"dark"`. |
| `beforeSend` | | `(payload) => payload`, may be async. Change the report, or return `false` to not send it. |
| `onSuccess` | | `(payload) => void` |
| `onError` | | `(error, payload) => void`, for every failed attempt. |

The default types are `bug`, `suggestion`, `feature` and `note`. To rename, remove, reorder or add types, pass your own list:

```js
init({
  endpoint: "/api/feedback",
  types: [
    { id: "bug", label: "Something is broken" },
    { id: "idea", label: "I have an idea" },
  ],
});
```

When Wrongclick's own request fails, the error in `onError` has a `reason`: `"network"`, `"timeout"`, `"redirect"` or `"status"`. With `"status"`, `error.status` is the HTTP status. Any other error comes from your own callbacks.

Reports are never retried automatically. The user sees the error, keeps the text and can try again. Every attempt has the same `reportId`, so your server can discard duplicates.

## Authentication

**Anything in browser code is visible to your users.** Use the session cookie or a short-lived token of the user, never a shared API key.

**Session cookie, same origin.** Nothing to do. Cookies are sent by default.

**Bearer token.** The function runs on every attempt, so an expired token is replaced:

```js
init({
  endpoint: "/api/feedback",
  headers: async () => ({ Authorization: `Bearer ${await getToken()}` }),
});
```

**CSRF token.** For example from a meta tag:

```js
init({
  endpoint: "/api/feedback",
  headers: () => ({
    "X-CSRF-Token": document.querySelector('meta[name="csrf-token"]').content,
  }),
});
```

**Session cookie, another origin.** Set `credentials: "include"`. Your server must then answer the `OPTIONS` preflight and the `POST` with these headers, and the cookie needs `SameSite=None; Secure` if the two sites are unrelated:

```
Access-Control-Allow-Origin: https://erp.example.com
Access-Control-Allow-Credentials: true
Access-Control-Allow-Headers: Content-Type
```

Add your own header names, such as `Authorization` or `X-CSRF-Token`, to the last line. Without `credentials: "include"`, other origins need everything except `Access-Control-Allow-Credentials`.

An endpoint that redirects counts as a failure. An expired session often redirects to a login page that answers 200, and the report would be lost.

## Your server

This is a report:

```json
{
  "schemaVersion": 1,
  "reportId": "3f0c1f6e-8d0b-4a55-9a53-0f6f6a5f7c11",
  "type": "bug",
  "message": "The total doesn't update when I change the quantity.",
  "fields": {},
  "capturedAt": "2026-12-22T04:08:00.000Z",
  "submittedAt": "2026-12-22T04:08:41.000Z",
  "page": {
    "url": "https://erp.example.com/orders/1042",
    "title": "Order 1042",
    "referrer": ""
  },
  "frame": null,
  "element": {
    "selector": "html > body > main > p > b",
    "shortSelector": "[data-testid=\"order-total\"]",
    "shadowPath": null,
    "tag": "b",
    "text": "$240.00",
    "attributes": { "class": "total", "data-testid": "order-total" },
    "rect": { "x": 812, "y": 430, "width": 96, "height": 24 },
    "formValues": null
  },
  "client": {
    "userAgent": "Mozilla/5.0 ...",
    "language": "en-US",
    "timeZone": "America/Denver",
    "viewport": { "width": 1440, "height": 900 },
    "scroll": { "x": 0, "y": 320 },
    "devicePixelRatio": 2
  },
  "context": { "appVersion": "4.2.0" }
}
```

To find the element, open `page.url` and run `document.querySelector(selector)` in the browser console. If `frame` is filled in, first go through each iframe in `frame.path`. If `shadowPath` is filled in, go through each `shadowRoot`.

The package has TypeScript types (`WrongclickPayload`) and a JSON Schema: `wrongclick/payload.schema.json`. `schemaVersion` only changes when existing properties do, so accept properties you don't know.

**Treat every report as untrusted input:**

- Take the user from your own session. `context` comes from the browser and can be forged.
- Escape everything you show. A message or element text can contain HTML.
- Check the shape and limit the size.

An example with Express and [Ajv](https://ajv.js.org), where `req.user` comes from your own login code:

```js
import Ajv from "ajv";
import express from "express";
import schema from "wrongclick/payload.schema.json" with { type: "json" };

const ajv = new Ajv({ allowUnionTypes: true, formats: { "date-time": true } });
const isReport = ajv.compile(schema);
const app = express();

app.post("/api/feedback", express.json({ limit: "200kb" }), async (req, res) => {
  if (!req.user) return res.sendStatus(401);
  if (!isReport(req.body)) return res.sendStatus(400);

  // reportId is the same when a user retries, so make it unique in your database.
  await saveReport({ ...req.body, reportedBy: req.user.id });
  res.sendStatus(204);
});
```

## Triggers

```js
init({ endpoint: "/api/feedback", trigger: { mode: "modifier", modifier: "alt" } });
```

| `mode` | What happens |
|---|---|
| `"modifier"` | Default. The modifier + right-click opens the menu. A plain right-click is untouched. |
| `"always"` | Every right-click opens the menu. With the modifier, users get the normal one. |
| `"picker"` | Right-click does nothing special. Your own button starts the picker. |

`modifier` is `"alt"` (default), `"ctrl"` or `"shift"`. Alt is the default for a reason: Firefox keeps Shift + right-click for itself, and on a Mac, Ctrl + click *is* a right-click. Some Linux window managers use Alt + click to move windows. If that affects your users, choose another modifier or offer a button.

**A button in your application** works in every mode. The user points at an element and clicks it, without activating it. Esc cancels:

```js
const wrongclick = init({ endpoint: "/api/feedback", trigger: { mode: "picker" } });
document.querySelector("#report").addEventListener("click", () => wrongclick.startPicker());
```

**A keyboard shortcut** for people who don't use a mouse:

```js
let lastFocused = document.body;
document.addEventListener("focusin", (event) => {
  lastFocused = event.target;
});
document.addEventListener("keydown", (event) => {
  if (event.altKey && event.shiftKey && event.code === "KeyR") wrongclick.openFor(lastFocused);
});
```

**Leave a part of the page alone,** such as a map with its own menu. This applies to right-clicks, not to the picker or `openFor()`:

```js
init({
  endpoint: "/api/feedback",
  shouldTrigger: (event, element) => !element.closest(".map"),
});
```

## Extra fields

For every type, or for one type:

```js
init({
  endpoint: "/api/feedback",
  fields: [{ id: "phone", label: "Phone number", type: "text" }],
  types: [
    {
      id: "bug",
      label: "Bug report",
      fields: [
        {
          id: "severity",
          label: "How bad is it?",
          type: "select",
          required: true,
          options: [
            { value: "low", label: "Annoying" },
            { value: "high", label: "I can't work" },
          ],
        },
      ],
    },
    { id: "idea", label: "Idea" },
  ],
});
```

| Setting | |
|---|---|
| `id` | The name of the answer in the payload's `fields`. Use each `id` once per form. |
| `label` | The text next to it. |
| `type` | `"text"`, `"textarea"`, `"select"` or `"checkbox"`. |
| `required` | `true` if it must be answered. A required checkbox must be checked. |
| `options` | For a select: a list of `{ value, label }`. |

The answers arrive as `"fields": { "phone": "", "severity": "high" }`. A checkbox gives `true` or `false`.

## Form values

What is in the form fields often explains a bug, but can also be confidential. By default, nothing is captured. You decide with `capture`:

```js
init({ endpoint: "/api/feedback", capture: { formValues: "marked", formValuesScope: "form" } });
```

| Setting | Default | |
|---|---|---|
| `formValues` | `"off"` | `"marked"` captures only fields on or inside an element with `data-wrongclick-capture`. `"all"` captures every field. A function `(control) => boolean` decides per field. |
| `formValuesScope` | `"element"` | The selected element and the fields inside it. `"form"` adds the rest of the form it belongs to, so a right-click on Save reports the whole form. |
| `maxFormControls` | `50` | The most fields in one report. |
| `maxValueLength` | `500` | Characters kept per value. Longer ones are marked `truncated`. |

Whatever you set, these are **never** captured: password, hidden and file fields, fields whose `autocomplete` says they hold a password, one-time code or payment card, and anything inside `data-wrongclick-private`.

Users see the captured values in the form and can leave them out.

Marks don't carry over into iframes. Mark the fields inside the frame's own page.

## Privacy

Wrongclick makes one request: the report. It loads nothing from other servers.

Besides the message, a report has the element's selector, tag, position, visible text (up to 200 characters) and some attributes, plus the page address and title and basic browser details. What a user typed is never part of the text or attributes.

**Keep an area out.** Inside this element, no text or form values are captured, and no attributes except `id` and `class`:

```html
<section data-wrongclick-private>...</section>
```

**Change what is captured,** all in `capture`:

| Setting | Default | |
|---|---|---|
| `captureText` | `true` | `false` leaves out all element text. |
| `attributes` | `id`, `class`, `name`, `type`, `role`, `title`, `alt`, `href`, `aria-label` | Attributes that may be captured. `value` never is. |
| `testAttributes` | `["data-testid"]` | Attributes to prefer for `shortSelector`. They are captured too. |
| `getSelector` | | `(element) => string`. Replaces how `selector` is made. |

**Redact anything else** before it is sent:

```js
init({
  endpoint: "/api/feedback",
  beforeSend: (payload) => {
    payload.page.url = payload.page.url.split("?")[0];
    payload.page.referrer = "";
    return payload;
  },
});
```

**What to watch for:**

- Widgets built from plain elements, such as a `<div>` that looks like a select, show their value as ordinary text. Use `data-wrongclick-private` or `captureText: false`.
- When a "show password" button turns a password field into a text field, only its `autocomplete` attribute still gives it away. Mark such fields private.
- A form submitted with GET puts its values in the address. They can then be in `page.url`, `page.referrer` or a frame's `url`.

## Iframes

| The frame is from | What to do |
|---|---|
| the same origin | Nothing. It works, also when frames are nested, added later or navigate. |
| another origin, your own code | Load Wrongclick in the frame and call `connectFrame()`. |
| another origin, not your code | Nothing works inside it. In picker mode, users can select the frame as a whole. |

To connect a frame from another origin, list it in the main page:

```js
init({
  endpoint: "/api/feedback",
  frames: { allowedOrigins: ["https://widgets.example.com"] },
});
```

And call this in the frame:

```js
import { connectFrame } from "wrongclick";

connectFrame({ parentOrigin: "https://erp.example.com" });
```

By script tag, it is `Wrongclick.connectFrame()`. Use exact origins, without a path or wildcard.

| Setting in `frames` | Default | |
|---|---|---|
| `sameOrigin` | `true` | `false` ignores frames from the same origin. |
| `allowedOrigins` | `[]` | Origins of the frames that may connect. |

| Setting of `connectFrame()` | |
|---|---|
| `parentOrigin` | Required. The origin of the page around the frame. |
| `capture` | As in `init()`. The settings of the main page don't apply in this frame. |
| `shouldTrigger` | As in `init()`, for this frame. |
| `allowedOrigins` | For frames inside this frame: their origins. They call `connectFrame()` too, with this frame as their parent. |

The endpoint, headers and context stay in the main page and are never sent to a frame. `connectFrame()` returns an object with `destroy()`.

If a page in a same-origin frame calls `init()` itself, it handles its own right-clicks.

**Framesets:** call `init()` in the frameset page. The menu and form appear in the frame the user clicked. If that one is too small or from another origin, they appear in the largest frame of the same origin.

## Theming

Set these CSS properties anywhere above the UI, such as on `:root`:

```css
:root {
  --wrongclick-accent: #7a1fa2;
  --wrongclick-font: "Inter", sans-serif;
}
```

| Property | Light | Dark | Used for |
|---|---|---|---|
| `--wrongclick-background` | `#ffffff` | `#1f2328` | Menu, form and inputs |
| `--wrongclick-surface` | `#f6f8fa` | `#2d333b` | Buttons and captured values |
| `--wrongclick-text` | `#1f2328` | `#f0f3f6` | Text |
| `--wrongclick-muted` | `#59636e` | `#a9b4bf` | Less important text |
| `--wrongclick-border` | `#7d8590` | `#8b949e` | Borders |
| `--wrongclick-accent` | `#0b57d0` | `#a8c7fa` | Submit button, focus ring and highlight |
| `--wrongclick-accent-text` | `#ffffff` | `#062e6f` | Text on the submit button |
| `--wrongclick-error` | `#b3261e` | `#ffb4ab` | Error messages |
| `--wrongclick-font` | `system-ui, sans-serif` | | Font family |
| `--wrongclick-radius` | `8px` | | Rounded corners |

For different colors in light and dark, use `light-dark(#7a1fa2, #d9a8f0)` as the value. Keep enough contrast: the defaults meet WCAG 2.2 AA.

For anything else, style the parts with `wrongclick-ui::part(name)`. The parts are `panel`, `highlight`, `menu`, `menuitem`, `form`, `heading`, `message`, `field`, `button`, `primary-button`, `error` and `status`:

```css
wrongclick-ui::part(panel) {
  box-shadow: none;
}
```

The UI is in a shadow root, so your page's styles and Wrongclick's don't affect each other. It is always above your page, also above an open modal dialog, so there is no `z-index` to set.

## Texts

Replace any text with `labels`. The names of report types and extra fields are in `types` and `fields`.

```js
init({ endpoint: "/api/feedback", labels: { submit: "Senden", cancel: "Abbrechen" } });
```

| Label | English |
|---|---|
| `dialog` | Feedback |
| `menu` | What would you like to send? |
| `target` | About |
| `message` | Message |
| `counter` | {count} / {max} |
| `includeFormValues` | Include form values |
| `showFormValues` | Show form values ({count}) |
| `checked` | checked |
| `notChecked` | not checked |
| `submit` | Submit |
| `retry` | Try again |
| `cancel` | Cancel |
| `close` | Close |
| `sending` | Sending… |
| `success` | Thank you. Your report was sent. |
| `optional` | {field} (optional) |
| `choose` | Choose… |
| `fieldMissing` | Answer this first: {field} |
| `messageMissing` | Write a message first. |
| `confirmDiscard` | Discard what you wrote? |
| `discard` | Discard |
| `keepWriting` | Keep writing |
| `notSent` | Your report was not sent. |
| `errorOther` | The report couldn't be sent. Try again. |
| `errorNetwork` | Couldn't reach the server. Check your connection and try again. |
| `errorTimeout` | The server took too long to answer. Try again. |
| `errorRedirect` | The report wasn't accepted. You may be signed out: sign in in another tab, then try again. |
| `errorStatus` | The server didn't accept the report (error {status}). Try again. |

Keep words in braces, such as `{count}`. They are filled in.

The form follows the text direction of your page.

## Methods

`init()` returns an object with these methods:

| Method | What it does |
|---|---|
| `openFor(element)` | Opens the menu for an element, also one inside a same-origin frame. |
| `startPicker()` | Lets the user point at an element. |
| `setContext(context)` | Replaces the `context` option, such as after a login. |
| `disable()` | Leaves every right-click alone. A form that is open stays open. |
| `enable()` | Undoes `disable()`. |
| `destroy()` | Removes every listener and element, also in frames. |

A form in which the user has written something is never replaced. Calling `init()` again replaces the previous instance and logs a warning.

## Content Security Policy

Wrongclick works under a strict policy, without `unsafe-inline` or `unsafe-eval`. It only needs permission to load its script and to reach your endpoint (`connect-src`).

## Known limits

- **Browsers:** the latest two major versions of Chrome, Edge, Firefox and Safari on desktop, and the current Firefox ESR. Internet Explorer and Edge's Internet Explorer mode aren't supported. There, the script logs an error and does nothing.
- **Touch screens:** there is no long press. The picker needs a mouse or another pointer.
- **Firefox and `modifier: "shift"`:** this doesn't work, because Firefox never tells the page about it.
- **Frames from other origins:** what is inside can't be selected unless the frame calls `connectFrame()`. Sandboxed frames without `allow-same-origin` can't connect.
- **A parent that crashes:** a connected frame notices this after one lost right-click, and then leaves right-click alone.
- **Closed shadow roots:** the element around the shadow root is reported.
- **Disabled buttons and fields:** some browsers don't report right-clicks on them. The picker can select them.
- **Pop-up windows:** a window opened with `window.open()` needs its own `init()`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
