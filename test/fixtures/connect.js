// Tests can add options as JSON in the address, like in init.js.
const extra = new URLSearchParams(location.search).get("options");
window.connection = Wrongclick.connectFrame({
  parentOrigin: "http://erp.test",
  ...JSON.parse(extra ?? "{}"),
});
