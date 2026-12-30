import { expect, shownMessage, test } from "./checks";
import type { Page } from "@playwright/test";

async function open(page: Page, query = "") {
  await page.goto(`builder/tabletop/${query}`);
  await expect(page.locator(".builderLabel").first()).toBeVisible();
  // the table has focus, not a field
  await page.locator("body").click({ position: { x: 5, y: 5 } });
}

/**
 * Presses keys that belong together, as in 3j, with no wait between them. Before each key of its own,
 * Playwright takes a snapshot of the page for its trace, and on a slow machine that can
 * outlast the second quop waits for the next key.
 */
async function pressQuickly(page: Page, keys: string) {
  const cdp = await page.context().newCDPSession(page);
  await Promise.all([...keys].flatMap((key) => [
    cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key, text: key }),
    cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key }),
  ]));
  await cdp.detach();
}

test("⌘A, ⌘C, ⌘V paste copies of the parts one step over, and ⌘Z takes them back", async ({ page }) => {
  await open(page);
  const before = await page.locator(".builderLabel").count();

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+c");
  await shownMessage(page, /^Copied \d+ parts?\./m);
  await page.keyboard.press("ControlOrMeta+v");
  await shownMessage(page, /^Pasted \d+ parts?/m);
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
  await shownMessage(page, /^Couldn't paste\. The clipboard doesn't hold a setup\.$/m);
  expect(await page.locator(".builderLabel").count()).toBe(before);
});

test("Vim keys, when asked for: yy, p, u", async ({ page }) => {
  await open(page, "?keys=vim");
  const before = await page.locator(".builderLabel").count();

  await page.keyboard.press("ControlOrMeta+a");
  await pressQuickly(page, "yy");
  await shownMessage(page, /^Copied \d+ parts?\./m);
  await page.keyboard.press("p");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before * 2);
  await page.keyboard.press("u");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before);
  await page.keyboard.press("Control+r");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before * 2);
});

test("without ?keys=vim, p and u do nothing, and D still duplicates", async ({ page }) => {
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
  await open(page);
  const before = await page.locator(".builderLabel").count();
  const keys = page.getByRole("button", { name: /^Keys:/ });
  await expect(keys).toHaveAccessibleName("Keys: Normal");
  await expect(keys).toHaveText("");

  await keys.click();
  await page.getByRole("menuitemradio", { name: "Vim" }).click();
  await expect(keys).toHaveText(/Keys: Vim/);
  await shownMessage(page, /^Vim keys\.$/m);

  await page.reload();
  await expect(page.locator(".builderLabel").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Keys:/ })).toHaveText(/Keys: Vim/);
  await page.locator("body").click({ position: { x: 5, y: 5 } });

  // V selects all, 2j moves them two steps, gg fits, and yy then p pastes without a "⌘Z" note
  await page.keyboard.press("V");
  await pressQuickly(page, "2j");
  await pressQuickly(page, "yy");
  await page.keyboard.press("p");
  expect(await shownMessage(page, /^Pasted \d+ parts?/m)).not.toContain("⌘Z");
  await expect.poll(() => page.locator(".builderLabel").count()).toBe(before * 2);

  await page.getByRole("button", { name: /^Keys:/ }).click();
  await page.getByRole("menuitemradio", { name: "Normal" }).click();
  await page.keyboard.press("p");
  expect(await page.locator(".builderLabel").count()).toBe(before * 2);
});

test("Vim: 3j moves the parts three grid steps, J one fine step, and k one step back", async ({ page }) => {
  await open(page, "?keys=vim");
  const zs = () => page.evaluate(() =>
    (JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").components as { position: number[] }[] | undefined)?.map((c) => c.position[2]),
  );
  await expect.poll(zs, "the table is saved").toBeTruthy();
  const start = (await zs())!;
  // the autosave is behind the table
  const expectMovedMm = (mm: number) => expect.poll(async () => (await zs())!.map((z, i) => z - start[i])).toEqual(start.map(() => mm));
  await page.keyboard.press("V");
  await pressQuickly(page, "3j");
  await expectMovedMm(75);
  await page.keyboard.press("J");
  await expectMovedMm(80);
  await page.keyboard.press("k");
  await expectMovedMm(55);
});
