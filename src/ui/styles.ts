/** Styles for everything in the shadow root. Applied as a constructable stylesheet (I2). */
export const styles = `
:host {
  all: initial !important;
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
  color: #1f2328;
  font: 14px/1.45 system-ui, sans-serif;
}
dialog::backdrop {
  background: transparent;
}
.highlight {
  position: absolute;
  outline: 2px solid #0b57d0;
  outline-offset: 1px;
  background: rgb(11 87 208 / 12%);
  pointer-events: none;
}
.panel {
  position: absolute;
  max-width: 100%;
  max-height: 100%;
  overflow: auto;
  border: 1px solid #8c959f;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 8px 24px rgb(0 0 0 / 20%);
}
.panel:focus {
  outline: none;
}
[role="menu"] {
  min-width: 180px;
  padding: 4px;
}
button,
textarea {
  font: inherit;
  color: inherit;
}
button {
  min-height: 32px;
  padding: 4px 14px;
  border: 1px solid #8c959f;
  border-radius: 6px;
  background: #f6f8fa;
  cursor: pointer;
}
button:hover {
  background: #e7ebef;
}
button.primary {
  border-color: #0b57d0;
  background: #0b57d0;
  color: #fff;
}
button.primary:hover {
  background: #0842a0;
}
button:disabled {
  opacity: 0.6;
  cursor: default;
}
[role="menuitem"] {
  display: block;
  width: 100%;
  border: 0;
  border-radius: 4px;
  background: transparent;
  text-align: start;
}
:focus-visible {
  outline: 2px solid #0b57d0;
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
  color: #59636e;
  overflow-wrap: anywhere;
}
code {
  font: 13px ui-monospace, monospace;
}
label {
  font-weight: 600;
}
textarea {
  display: block;
  width: 100%;
  margin-top: 4px;
  padding: 6px 8px;
  border: 1px solid #8c959f;
  border-radius: 6px;
  background: #fff;
  resize: vertical;
}
.counter {
  color: #59636e;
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
  border-radius: 6px;
  background: #f6f8fa;
  overflow-wrap: anywhere;
  white-space: pre-line;
}
dt {
  color: #59636e;
  font-size: 12px;
}
dd {
  margin: 0 0 6px;
}
.error {
  color: #b3261e;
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
