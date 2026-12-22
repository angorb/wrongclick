/** Styles for everything in the shadow root. Applied as a constructable stylesheet (I2). */
export const styles = `
:host {
  all: initial !important;
}
dialog {
  position: fixed;
  inset: 0;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  background: transparent;
  color: #1a1a1a;
  font: 14px/1.4 system-ui, sans-serif;
}
dialog::backdrop {
  background: transparent;
}
.panel {
  position: absolute;
  box-sizing: border-box;
  max-width: 100%;
  max-height: 100%;
  overflow: auto;
  padding: 4px;
  border: 1px solid #767676;
  border-radius: 6px;
  background: #fff;
}
button,
textarea {
  font: inherit;
  color: inherit;
}
[role="menuitem"] {
  display: block;
  width: 100%;
  padding: 6px 12px;
  border: 0;
  background: transparent;
  text-align: start;
}
[role="menuitem"]:focus {
  outline: 2px solid #0b57d0;
  outline-offset: -2px;
}
`;
