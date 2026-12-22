// Starts Wrongclick the way a host page would. Shared by every fixture that calls init().
// Tests can add options as JSON in the address: ?options={"timeoutMs":500}
const extra = new URLSearchParams(location.search).get("options");
window.wrongclick = Wrongclick.init({
  endpoint: "/api/feedback",
  frames: { allowedOrigins: ["http://widgets.test"] },
  ...JSON.parse(extra ?? "{}"),
});
