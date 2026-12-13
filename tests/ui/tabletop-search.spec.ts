import { expect, test } from "./checks";

test("⌘K opens the search box, and a part's name selects it", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const input = page.getByTestId("spotlight-input");
  await expect(input).toBeFocused();
  await input.fill("spectrometer");
  await expect(page.getByRole("option").first()).toHaveAttribute("id", "builder-spotlight-part:spectrometer-1");
  await input.press("Enter");
  await expect(page.getByTestId("spotlight")).toBeHidden();
  await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();
});

test("the search field opens the search box, and a command runs from it", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const input = page.getByTestId("spotlight-input");
  await input.fill("shortcuts");
  await input.press("Enter");
  await expect(page.locator("#builder-cheat-sheet")).toBeVisible();
});

test("/ opens the search box and Esc closes it without deselecting", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await expect(page.locator("canvas")).toBeVisible();
  await page.keyboard.press("/");
  const input = page.getByTestId("spotlight-input");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await input.fill("mirror");
  await input.press("Enter");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector).toBeVisible();
  await page.keyboard.press("/");
  await page.getByTestId("spotlight-input").press("Escape");
  await expect(page.getByTestId("spotlight")).toBeHidden();
  await expect(inspector).toBeVisible();
});
