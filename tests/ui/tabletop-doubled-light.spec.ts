import { expect, footOnceStill, test } from "./checks";

test("a branch of doubled light is selected and saved apart from the laser's own light", async ({ page }) => {
  const r = Math.SQRT1_2;
  const setup = {
    version: 32,
    components: [
      { id: "laser", type: "laser-source", position: [-200, 100, 0], orientation: [0, 0, 0, 1], label: "Laser" },
      { id: "crystal", type: "nonlinear-crystal", position: [-100, 100, 0], orientation: [0, 0, 0, 1], label: "Crystal", doubledColor: "#22c55e" },
      { id: "dichroic", type: "dichroic-mirror", position: [0, 100, 0], orientation: [0, 0, 0, 1], aim: "blue", label: "Dichroic" },
      { id: "blue", type: "photodiode", position: [0, 100, 160], orientation: [0, -r, 0, r], label: "Blue" },
      { id: "red", type: "photodiode", position: [160, 100, 0], orientation: [0, 0, 0, 1], label: "Red" },
    ],
    beams: [], connections: [], frames: [], groups: [],
  };
  await page.addInitScript((scene) => localStorage.setItem("quop.builder.scene.v1", scene), JSON.stringify(setup));
  await page.goto("builder/tabletop/");
  await page.getByRole("region", { name: "See the beam on a Monitor" }).getByRole("button", { name: "Got it" }).click();
  await page.getByRole("button", { name: "Camera" }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  await page.getByRole("button", { name: "Minimise Light" }).click();

  const foot = (name: string) => footOnceStill(page.locator(".builderLabel").filter({ hasText: new RegExp(`^${name}$`) }));
  const [dichroic, blue] = [await foot("Dichroic"), await foot("Blue")];
  await page.mouse.click((dichroic.x + blue.x) / 2, (dichroic.y + blue.y) / 2);
  await expect(page.getByRole("heading", { name: "Branch" })).toBeVisible();
  await expect(page.locator(".builderInspector")).toContainText("Laser → Blue");

  await page.getByRole("button", { name: "Hide this branch" }).click();
  await expect(page.getByRole("button", { name: "Show this branch" })).toBeVisible();
  const beams = () => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").beams);
  await expect.poll(async () => (await beams()).length).toBe(1);
  expect((await beams())[0]).toMatchObject({ path: ["laser", "crystal", "dichroic", "blue"], harmonic: 2, color: "#22c55e", hidden: true });
});
