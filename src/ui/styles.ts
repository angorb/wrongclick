/**
 * Styles for everything in the shadow root. The host can set each --wrongclick-* property
 * anywhere above our element, such as on :root (I5). There are no animations, so there is
 * nothing to change for reduced motion.
 */
export const styles = `
:host {
  all: initial !important;
  color-scheme: light dark !important;
}
/* Not on :host, because a page rule such as "* { --text: red }" would win there. */
dialog,
.overlay {
  --background: var(--wrongclick-background, light-dark(#ffffff, #1f2328));
  --surface: var(--wrongclick-surface, light-dark(#f6f8fa, #2d333b));
  --text: var(--wrongclick-text, light-dark(#1f2328, #f0f3f6));
  --muted: var(--wrongclick-muted, light-dark(#59636e, #a9b4bf));
  --border: var(--wrongclick-border, light-dark(#7d8590, #8b949e));
  --accent: var(--wrongclick-accent, light-dark(#0b57d0, #a8c7fa));
  --accent-text: var(--wrongclick-accent-text, light-dark(#ffffff, #062e6f));
  --error: var(--wrongclick-error, light-dark(#b3261e, #ffb4ab));
  --font: var(--wrongclick-font, system-ui, sans-serif);
  --radius: var(--wrongclick-radius, 8px);
}
:host([data-theme="light"]) {
  color-scheme: light !important;
}
:host([data-theme="dark"]) {
  color-scheme: dark !important;
}
[hidden] {
  display: none !important;
}
* {
  box-sizing: border-box;
}
dialog {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  background: transparent;
  color: var(--text);
  font: 14px/1.45 var(--font);
}
.shield {
  opacity: 0;
}
dialog::backdrop {
  background: transparent;
}
.overlay {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  background: transparent;
  pointer-events: none;
}
.highlight {
  position: absolute;
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  pointer-events: none;
}
.panel {
  position: absolute;
  max-width: 100%;
  max-height: 100%;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--background);
  box-shadow: 0 8px 24px rgb(0 0 0 / 20%);
}
.panel:focus,
[role="menu"]:focus {
  outline: none;
}
[role="menu"] {
  min-width: 180px;
  padding: 4px;
}
button,
textarea,
select,
input {
  font: inherit;
  color: inherit;
}
button {
  min-height: 32px;
  padding: 4px 14px;
  border: 1px solid var(--border);
  border-radius: calc(var(--radius) * 0.75);
  background: var(--surface);
  cursor: pointer;
}
button:hover {
  background: color-mix(in srgb, var(--surface) 90%, var(--text));
}
button.primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-text);
}
button.primary:hover {
  background: color-mix(in srgb, var(--accent) 85%, var(--text));
}
button:disabled {
  opacity: 0.6;
  cursor: default;
}
[role="menuitem"] {
  display: block;
  width: 100%;
  border: 0;
  border-radius: calc(var(--radius) * 0.5);
  background: transparent;
  text-align: start;
}
:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.form {
  width: 340px;
  max-width: 100%;
  padding: 16px 16px 0;
}
h2 {
  margin: 0;
  font-size: 16px;
}
p {
  margin: 0;
}
.target {
  margin: 2px 0 12px;
  color: var(--muted);
  overflow-wrap: anywhere;
}
code {
  font: 13px ui-monospace, monospace;
}
label {
  font-weight: 600;
}
textarea,
select,
input[type="text"] {
  display: block;
  width: 100%;
  margin-top: 4px;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: calc(var(--radius) * 0.75);
  background: var(--background);
  resize: vertical;
}
select,
input[type="text"] {
  min-height: 32px;
}
[aria-invalid] {
  border-color: var(--error);
}
.field {
  display: block;
  margin-top: 10px;
}
.counter {
  color: var(--muted);
  font-size: 12px;
  text-align: end;
}
.checkbox {
  display: block;
  margin-top: 8px;
  font-weight: 400;
}
input[type="checkbox"] {
  width: 16px;
  height: 16px;
  margin: 0;
  vertical-align: -3px;
}
summary {
  min-height: 24px;
  cursor: pointer;
}
dl {
  margin: 4px 0;
  padding: 8px;
  border-radius: calc(var(--radius) * 0.75);
  background: var(--surface);
  overflow-wrap: anywhere;
  white-space: pre-line;
}
dt {
  color: var(--muted);
  font-size: 12px;
}
dd {
  margin: 0 0 6px;
}
.error {
  color: var(--error);
}
/* Only for screen readers. */
.announcement {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 0;
}
.actions p {
  flex-basis: 100%;
}
.status:not(:empty) {
  padding: 0 16px 12px;
}
.status:first-child:not(:empty) {
  padding: 16px 16px 0;
}
`;
