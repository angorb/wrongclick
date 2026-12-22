// Copies what focus-trapping modal libraries do: hold the focus inside the modal and cancel
// Tab so they can move it themselves.
const modal = document.querySelector("#modal");
const field = modal.querySelector("input");

document.addEventListener(
  "focusin",
  (event) => {
    if (modal.contains(event.target)) return;
    event.stopImmediatePropagation();
    field.focus();
  },
  true,
);
document.addEventListener(
  "keydown",
  (event) => {
    if (event.key !== "Tab") return;
    event.preventDefault();
    field.focus();
  },
  true,
);
field.focus();
