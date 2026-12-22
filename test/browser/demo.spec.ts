import { altRightClick, centerOf, expect, test } from "./helpers";

test("section 11: the demo page shows a report that was sent from it", async ({
  page,
  cspViolations,
}) => {
  await page.goto("/");
  const { x, y } = await centerOf(page, "[data-testid=order-total]");
  await altRightClick(page, x, y);
  await page.getByRole("menuitem", { name: "Suggestion" }).click();
  // Other tests send reports to the same mock endpoint.
  const message = `Demo ${Date.now()} ${Math.random()}`;
  await page.keyboard.type(message);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText(`suggestion: ${message}`)).toBeVisible();
  expect(cspViolations).toEqual([]);
});
