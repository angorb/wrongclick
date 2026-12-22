// Records what the host page itself sees, so tests can check what reaches it.
window.seen = { contextmenu: [], keydown: 0, click: 0 };
window.addEventListener("contextmenu", (event) => {
  window.seen.contextmenu.push({ prevented: event.defaultPrevented });
});
document.addEventListener("keydown", () => window.seen.keydown++);
document.addEventListener("click", () => window.seen.click++);
