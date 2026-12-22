// Fills in values the way a user does: as current values, not as attributes.
for (const control of document.querySelectorAll("[data-fill]")) {
  control.value = control.dataset.fill;
  control.removeAttribute("data-fill");
}

// An open shadow root, with another one inside.
const outer = document.querySelector("#host").attachShadow({ mode: "open" });
outer.innerHTML = '<p>In a shadow root</p><section><div id="inner-host"></div></section>';
const inner = outer.querySelector("#inner-host").attachShadow({ mode: "open" });
inner.innerHTML = '<button id="deep" type="button">Deep</button><button type="button">Two</button>';
