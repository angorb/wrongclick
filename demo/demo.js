const endpoint = document.querySelector("#endpoint");
const mode = document.querySelector("#mode");
const theme = document.querySelector("#theme");
let wrongclick;

function start() {
  wrongclick?.destroy();
  wrongclick = Wrongclick.init({
    endpoint: endpoint.value,
    timeoutMs: 3000,
    trigger: { mode: mode.value },
    theme: theme.value,
    capture: { formValues: "all", formValuesScope: "form" },
    fields: [
      {
        id: "severity",
        label: "Severity",
        type: "select",
        options: [
          { value: "low", label: "Annoying" },
          { value: "high", label: "I can't work" },
        ],
      },
    ],
    context: { userId: "u_123", appVersion: "4.2.0" },
  });
}

for (const select of [endpoint, mode, theme]) select.addEventListener("change", start);
document.querySelector("#pick").addEventListener("click", () => wrongclick.startPicker());
start();

// Show what the mock endpoint received. Reports are untrusted text, so use textContent.
let shown = "";
async function refresh() {
  const response = await fetch("/api/reports");
  const text = await response.text();
  if (text === shown) return;
  shown = text;

  const reports = JSON.parse(text);
  document.querySelector("#empty").hidden = reports.length > 0;
  document.querySelector("#reports").replaceChildren(
    ...reports.map((report, index) => {
      const details = document.createElement("details");
      details.open = index === 0;
      const summary = document.createElement("summary");
      summary.textContent = `${report.type}: ${report.message}`;
      const json = document.createElement("pre");
      json.textContent = JSON.stringify(report, null, 2);
      details.append(summary, json);
      return details;
    }),
  );
}
refresh();
setInterval(refresh, 1000);
