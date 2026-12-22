let wrongclick;

function start(endpoint) {
  wrongclick?.destroy();
  wrongclick = Wrongclick.init({
    endpoint,
    timeoutMs: 3000,
    capture: { formValues: "all", formValuesScope: "form" },
  });
}

const endpointSelect = document.querySelector("#endpoint");
endpointSelect.addEventListener("change", () => start(endpointSelect.value));
start(endpointSelect.value);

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
