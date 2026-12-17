import type { Locator } from "@playwright/test";

export async function zoomAction(chart: Locator, action: "Zoom in" | "Zoom out" | "Cancel zoom") {
  await chart.getByRole("button", { name: "Zoom", exact: true }).click();
  await chart.getByRole("group", { name: "Zoom options", exact: true }).getByRole("button", { name: action, exact: true }).click();
}
