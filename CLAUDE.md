# Wrongclick

Browser library: right-click an element, write a report, POST it as JSON. `REQUIREMENTS.md` is the source of truth. Don't deviate from it silently: propose a change, get it approved, then update that file in its own commit.

## Commands

| Command | What it does |
|---|---|
| `npm run check` | Everything below, in order |
| `npm run lint` / `npm run format` | Biome check / check and fix |
| `npm run typecheck` | Types of `src/` and `test/` |
| `npm run test:unit` | Vitest, inside real Chromium, Firefox and WebKit |
| `npm run test:browser` | Build, then Playwright in the same three engines |
| `npm run size` | Script-tag build against the 20 kB gzip limit (needs a build) |

One browser test: `npm run build && npx playwright test --project=firefox -g "L8"`.
First-time setup: `npm install`, then `npx playwright install --with-deps chromium firefox webkit`.

## Architecture

- `src/init.ts`: the instance in the top page. Connects triggers, frames and UI.
- `src/connect-frame.ts`: the entry point for cross-origin frames.
- `src/trigger.ts`: whether a right-click is ours, and how we take it over.
- `src/frames/tracker.ts`: finds every same-origin frame. `geometry.ts` converts coordinates and picks the window that shows the UI. `messages.ts` is the `postMessage` protocol.
- `src/capture/`: everything read from the page. No UI, and nothing here sends anything. `privacy.ts` holds all privacy rules, and `text.ts` is the only code that collects text. `target.ts` and `page.ts` are the entry points.
- `src/report/`: builds the payload and turns it into JSON. `src/payload-types.ts` has the payload types.
- `src/safe-dom.ts`: `read(element, "property")`. Use it for every property of a host element.
- `src/ui/root.ts`: the shadow root and the one modal `<dialog>` that holds all UI.
- `scripts/serve.js`: test server. It is also the browsers' proxy, so any `*.test` host name works. Fixtures get a strict CSP.

## Decisions that are easy to undo by accident

- **All UI goes in one modal `<dialog>`.** Without `showModal()`, the menu can't be used while the host has a native modal open.
- **Trigger listeners sit on `window` in the capture phase**, so they run before the page's own handlers.
- **`trackFrames` calls `attach` repeatedly for the same window.** Only add listeners that are the same function every time.
- **`document.open()` removes listeners but not observers**, hence the `MutationObserver` in the tracker.
- **Create stylesheets with the constructor of the window that shows them.** They don't work across documents.
- **Every listener gets the instance's `AbortSignal`**, so `destroy()` removes them all.
- **Set styles through `element.style.x`**, never a `style` attribute or `<style>` tag (CSP).
- **Read host elements through `read()`**, not `element.id`. `<input name="id">` replaces `form.id`, and any other property, with the input.
- **Never add a second way to read text, attributes or values.** Go through `privacy.ts`, or a private value will leak.
- **Never use `JSON.stringify` on objects or arrays.** Old Prototype.js versions break it. Use `serialize()`.
- **Don't run a full selector path through `querySelectorAll` to check it.** WebKit takes seconds on large tables. Each step is unique among its siblings instead.
- **No `instanceof HTMLElement`**: elements from another frame fail it. Use `localName` or `nodeType`.

## Conventions

- American English everywhere.
- No runtime dependencies. Ask before adding a dev dependency.
- Put requirement IDs in test names: `test("F4: rejects ...")`.
- Every bug fix gets a test that failed before the fix.
- Never weaken, skip or delete a test to get a pass. If a browser can't do something, report it.
- No abstractions with a single use, and no features outside the requirements.
- Small local commits. Don't push or publish. `"private": true` stays until Nick says otherwise.

## Status

Milestones 1 (scaffold and risk spike) and 2 (capture core) are done. The capture core is not connected to the UI yet, and the menu is still a placeholder: no sending, options or accessibility work.
