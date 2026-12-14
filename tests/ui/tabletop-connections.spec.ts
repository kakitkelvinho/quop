import { expect, test } from "./checks";
import { mkdirSync } from "node:fs";

test("a connection route drags, undoes once, survives reload and resets", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto("builder/tabletop/");
  await page.getByRole("region", { name: "See the beam on a Monitor" }).getByRole("button", { name: "Got it" }).click();
  await page.getByRole("button", { name: "QUOP", exact: true }).click();
  await page.getByRole("menuitem", { name: /^\.json/ }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "connection.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      version: 23,
      components: [
        { id: "a", type: "block", position: [-300, 100, 0], orientation: [0, 0, 0, 1], label: "Start" },
        { id: "b", type: "block", position: [300, 100, 0], orientation: [0, 0, 0, 1], label: "End" },
      ],
      beams: [], frames: [], groups: [],
      connections: [{ id: "f", kind: "fiber", from: "a", to: "b", color: "#eab308", label: "Move this fibre", lengthM: 2, refractiveIndex: 1.468 }],
    })),
  });
  await page.getByRole("button", { name: "Replace the table" }).click();
  await page.getByRole("button", { name: "Close Setup JSON" }).click();
  await page.getByRole("button", { name: "Camera" }).click();
  await page.getByRole("menuitem", { name: /Top: Top view/ }).click();
  await page.getByRole("button", { name: "Minimise Light" }).click();
  // Leave room for the Inspector so both attached ends remain visible.
  await page.mouse.move(640, 450);
  for (let step = 0; step < 12; step += 1) await page.mouse.wheel(0, 100);
  await expect.poll(async () => {
    return page.locator(".builderLabel").filter({ hasText: /^End$/ }).evaluate((element) => {
      const foot = element.closest(".builderCallout")!.getBoundingClientRect();
      return foot.left;
    });
  }).toBeLessThan(960);

  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}"));
  await expect.poll(async () => (await saved()).connections?.[0]?.id).toBe("f");
  const original = await saved();
  const label = page.locator(".builderLabel").filter({ hasText: "Move this fibre" });
  await expect(label).toBeVisible();
  const box = (await label.boundingBox())!;
  const lift = await label.evaluate((element) => -Number(new DOMMatrix(getComputedStyle(element).transform).m42));
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + lift);
  const handle = page.locator('[data-connection-route-handle="f"]');
  await expect(handle).toBeVisible();
  const delay = await page.locator(".builderMetrics dd").innerText();
  const grip = (await handle.boundingBox())!;
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  const screenshot = async (stage: string) => {
    if (!process.env.ROUTE_SCREENSHOTS) return;
    const directory = "docs/reviews/fiber-routing";
    mkdirSync(directory, { recursive: true });
    await page.screenshot({ path: `${directory}/${process.env.ROUTE_SCREENSHOTS}-${stage}-${testInfo.project.name}.png` });
  };
  await screenshot("before");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 100, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await saved()).connections?.[0]?.routeOffsetMm).toBeTruthy();
  // Autosave can still hold an intermediate pointer move when the drag ends.
  await page.waitForTimeout(900);
  await screenshot("dragged");
  const moved = await saved();
  expect(moved.components).toEqual(original.components);
  expect(moved.connections[0].lengthM).toBe(2);
  await expect(page.locator(".builderMetrics dd")).toHaveText(delay);

  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(async () => (await saved()).connections?.[0]?.routeOffsetMm).toBeUndefined();
  await page.getByRole("button", { name: /^Redo/ }).click();
  await expect.poll(async () => (await saved()).connections?.[0]?.routeOffsetMm).toEqual(moved.connections[0].routeOffsetMm);
  await page.reload();
  await expect(label).toBeVisible();
  await expect.poll(async () => (await saved()).connections?.[0]?.routeOffsetMm).toEqual(moved.connections[0].routeOffsetMm);
  const movedLabel = (await label.boundingBox())!;
  const movedLift = await label.evaluate((element) => -Number(new DOMMatrix(getComputedStyle(element).transform).m42));
  await page.mouse.click(movedLabel.x + movedLabel.width / 2, movedLabel.y + movedLabel.height / 2 + movedLift);
  await page.getByRole("button", { name: "Reset route" }).click();
  await expect.poll(async () => (await saved()).connections?.[0]?.routeOffsetMm).toBeUndefined();
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(async () => (await saved()).connections?.[0]?.routeOffsetMm).toEqual(moved.connections[0].routeOffsetMm);
});
