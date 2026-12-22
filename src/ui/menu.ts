import type { ReportType } from "../config";
import { create, createButton } from "./dom";
import { labels } from "./labels";
import type { Surface } from "./surface";

const KEYS = ["ArrowDown", "ArrowUp", "Home", "End"];

/** Shows the report types in the panel (U1). */
export function showMenu(
  { doc, panel }: Surface,
  types: ReportType[],
  onChoose: (type: ReportType) => void,
): void {
  const items = types.map((type) =>
    createButton(doc, type.label, () => onChoose(type), { role: "menuitem" }),
  );
  const menu = create(doc, "div", { role: "menu", "aria-label": labels.menu }, items);

  menu.addEventListener("keydown", (event) => {
    if (!KEYS.includes(event.key)) return;
    event.preventDefault();
    const current = items.indexOf(event.target as HTMLButtonElement);
    const last = items.length - 1;
    const next = {
      ArrowDown: current === last ? 0 : current + 1,
      ArrowUp: current <= 0 ? last : current - 1,
      Home: 0,
      End: last,
    }[event.key] as number;
    items[next]?.focus();
  });

  panel.replaceChildren(menu);
  items[0]?.focus();
}
