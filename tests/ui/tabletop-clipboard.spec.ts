import { expect, test } from "./checks";
import type { Page } from "@playwright/test";

async function open(page: Page, query = "") {
  await page.goto(`builder/tabletop/${query}`);
  await expect(page.locator(".builderLabel").first()).toBeVisible();
  // the table has focus, not a field
  await page.locator("body").click({ position: { x: 5, y: 5 } });
}

test("⌘A, ⌘C, ⌘V paste copies of the parts one step over, and ⌘Z takes them back", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  const before = await page.locator(".builderLabel").count();

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+c");
  await expect(page.getByText(/^Copied \d+ parts?\./)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.getByText(/^Pasted \d+ parts?/)).toBeVisible();
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before * 2);

  // a second paste is a second set, not a repeat of the first
  await page.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before * 3);

  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before);
});

test("a paste that isn't a setup says so and changes nothing", async ({ page }) => {
  await open(page);
  const before = await page.locator(".builderLabel").count();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "just some words");
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.getByText("Couldn't paste. The clipboard doesn't hold a setup.")).toBeVisible();
  expect(await page.locator(".builderLabel").count()).toBe(before);
});

test("Vim keys, when asked for: yy, p, u", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, "?keys=vim");
  const before = await page.locator(".builderLabel").count();

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("y");
  await page.keyboard.press("y");
  await expect(page.getByText(/^Copied \d+ parts?\./)).toBeVisible();
  await page.keyboard.press("p");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before * 2);
  await page.keyboard.press("u");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before);
  await page.keyboard.press("Control+r");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before * 2);
});

test("without ?keys=vim, p and u do nothing, and D still duplicates", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  const before = await page.locator(".builderLabel").count();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("p");
  await page.keyboard.press("u");
  expect(await page.locator(".builderLabel").count()).toBe(before);
  await page.keyboard.press("d");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before * 2);
});

test("the status bar's Keys menu switches to Vim and back, and a reload keeps the choice", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  const before = await page.locator(".builderLabel").count();
  const keys = page.getByRole("button", { name: /^Keys:/ });
  await expect(keys).toHaveText(/Keys: Normal/);

  await keys.click();
  await page.getByRole("menuitemradio", { name: "Vim" }).click();
  await expect(keys).toHaveText(/Keys: Vim/);
  await expect(page.getByText("Vim keys.")).toBeVisible();

  await page.reload();
  await expect(page.locator(".builderLabel").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Keys:/ })).toHaveText(/Keys: Vim/);
  await page.locator("body").click({ position: { x: 5, y: 5 } });

  // V selects all, 2j moves them two steps, gg fits, and yy then p pastes without a "⌘Z" note
  await page.keyboard.press("V");
  await page.keyboard.press("2");
  await page.keyboard.press("j");
  await page.keyboard.press("y");
  await page.keyboard.press("y");
  await page.keyboard.press("p");
  const pasted = page.getByText(/^Pasted \d+ parts?/);
  await expect(pasted).toBeVisible();
  await expect(pasted).not.toContainText("⌘Z");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before * 2);

  await page.getByRole("button", { name: /^Keys:/ }).click();
  await page.getByRole("menuitemradio", { name: "Normal" }).click();
  await page.keyboard.press("p");
  expect(await page.locator(".builderLabel").count()).toBe(before * 2);
});

test("Vim: 3j moves the parts three grid steps, J one fine step, and k one step back", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, "?keys=vim");
  // the autosave is half a second behind the table
  const zs = async () => {
    await page.waitForTimeout(900);
    return page.evaluate(() =>
      (JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").components as { position: number[] }[]).map((c) => c.position[2]),
    );
  };
  const start = await zs();
  await page.keyboard.press("V");
  await page.keyboard.press("3");
  await page.keyboard.press("j");
  const down = await zs();
  expect(down.map((z, i) => z - start[i])).toEqual(start.map(() => 75));
  await page.keyboard.press("J");
  expect((await zs()).map((z, i) => z - start[i])).toEqual(start.map(() => 80));
  await page.keyboard.press("k");
  expect((await zs()).map((z, i) => z - start[i])).toEqual(start.map(() => 55));
});
