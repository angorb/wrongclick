// Loads the old libraries named in the address, in order: ?libraries=require-2.3.7,jquery-1.4.4
const libraries = new URLSearchParams(location.search).get("libraries");
for (const name of libraries?.split(",") ?? []) {
  document.write(`<script src="/test/fixtures/vendor/${name}.js"></script>`);
}
// Many old applications block right-click (L6).
document.oncontextmenu = () => false;
document.addEventListener("DOMContentLoaded", () => {
  document.querySelector("body").oncontextmenu = () => false;
});
