import { readFileSync } from "node:fs";
import { expect, test } from "./checks";

test("the Tabletop draws every Theme's labels as callouts, on through a change of Theme", async ({ page }) => {
  const setup = JSON.parse(readFileSync("docs/reviews/station-blueprint-labels/setup.json", "utf8"));
  await page.addInitScript((setup) => {
    localStorage.setItem("quop.builder.scene.v1", JSON.stringify(setup));
  }, setup);
  await page.goto("builder/tabletop/");
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await page.evaluate(() => document.fonts.ready);
  for (const theme of ["Space", "Station", "Blueprint"]) {
    await page.getByRole("button", { name: /^Theme:/ }).click();
    await page.getByRole("menuitemradio", { name: theme, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());
    await expect.poll(() => page.locator(".builderCallout").evaluateAll((callouts) => callouts.length === 6 && callouts.every((callout) => {
      const svg = callout.querySelector<SVGSVGElement>(".builderCallout__shape")!;
      const [underline] = svg.querySelectorAll("path");
      const leader = svg.querySelector<SVGPathElement>(".builderCallout__leader")!;
      // empty until the labels are first laid out
      if (!leader.getAttribute("d")) return false;
      const words = callout.querySelector(".builderLabel > span")!.getBoundingClientRect();
      const line = underline.getBoundingClientRect();
      const foot = callout.getBoundingClientRect(), origin = svg.getBoundingClientRect();
      const end = leader.getPointAtLength(leader.getTotalLength());
      return getComputedStyle(callout).visibility === "visible" && getComputedStyle(underline).stroke === getComputedStyle(callout.querySelector(".builderLabel")!).color &&
        line.left <= words.left && line.right >= words.right && line.bottom >= words.bottom &&
        Math.abs(Math.hypot(origin.left + end.x - foot.left, origin.top + end.y - foot.top) - 4) < 0.5;
    }))).toBe(true);
  }
});
