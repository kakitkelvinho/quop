import { readFile } from "node:fs/promises";

import type { Page } from "@playwright/test";

import { expect, test } from "./checks";

const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const texts = (page: Page) => page.locator(".slideStage .slideText");

/** What the texts say, without the degrees on a selected one's handle. */
async function expectWords(page: Page, words: string[]) {
  await expect.poll(() => texts(page).evaluateAll((all) => all.map((text) => {
    const copy = text.cloneNode(true) as Element;
    copy.querySelectorAll(".slideTurn").forEach((handle) => handle.remove());
    return copy.textContent;
  })), { timeout: 30_000 }).toEqual(words);
}

async function addText(page: Page) {
  await press(page, "Add");
  await page.getByRole("menuitem", { name: "Text" }).click();
  // without a press on the slide it goes where there is room
  await page.keyboard.press("Enter");
}

async function pickLayout(page: Page, name: string) {
  await press(page, "Layout");
  await page.getByRole("menuitemradio", { name }).click();
}

/** Until the change is over, the words on the slide are copies that are about to go. */
async function goToSlide(page: Page, number: number) {
  await press(page, `Slide ${number}`);
  await expect(page.locator(".slideChange")).toHaveCount(0);
}

/** Two slides on the example setup, the first with a title and a second text. */
async function makeTalk(page: Page) {
  await page.goto("builder/slides/");
  await expect(page.locator("canvas").first()).toBeVisible();
  await page.locator(".slidesDock__strip").click();
  await expect(page.getByRole("button", { name: "Present" })).toBeDisabled();
  await press(page, "Add slide");
  await pickLayout(page, "Setup");
  await addText(page);
  await page.keyboard.type("One laser goes");
  await page.keyboard.press("Escape");
  await press(page, "Slide 1");
  await addText(page);
  await page.keyboard.type("two ways");
  await page.keyboard.press("Escape");
  await press(page, "Slide 1");
  await press(page, "Add slide");
}

test("Slides: a text is typed on the slide, dragged into line with the title, and undone", async ({ page }) => {
  await makeTalk(page);
  await goToSlide(page, 1);
  await expectWords(page, ["One laser goes", "two ways"]);

  const title = (await texts(page).nth(0).boundingBox())!;
  const second = texts(page).nth(1);
  const before = (await second.boundingBox())!;
  await page.mouse.move(before.x + 10, before.y + 10);
  await page.mouse.down();
  await page.mouse.move(before.x + 200, before.y - 60, { steps: 4 });
  await expect(page.locator(".slideGuide")).toHaveCount(0);
  await page.mouse.move(before.x + 14, before.y - 60, { steps: 4 });
  await expect(page.locator(".slideGuide.is-x")).toBeVisible();
  await page.mouse.up();
  const after = (await second.boundingBox())!;
  expect(Math.abs(after.x - title.x)).toBeLessThan(1);
  expect(after.y).toBeLessThan(before.y - 50);

  // each slide's thumbnail shows its view
  for (const slide of [0, 1]) await expect(page.locator(".slidesThumb__picture").nth(slide)).toHaveCSS("background-image", /data:image/);

  await press(page, "Undo (⌘Z)");
  expect(Math.abs((await second.boundingBox())!.y - before.y)).toBeLessThan(1);

  // a second press types in it, and a text left without words goes
  await second.click();
  await second.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Escape");
  await expectWords(page, ["One laser goes"]);
});

/** A right-button drag over the table, which turns it. */
async function turn(page: Page) {
  const stage = (await page.locator("canvas").first().boundingBox())!;
  await page.mouse.move(stage.x + stage.width * 0.8, stage.y + stage.height * 0.8);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(stage.x + stage.width * 0.7, stage.y + stage.height * 0.8, { steps: 4 });
  await page.mouse.up({ button: "right" });
}
const savedViews = (page: Page) => page.evaluate(() =>
  (JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").slides ?? []).map((slide: { view: { positionMm: number[] } }) => slide.view.positionMm.map(Math.round).join()) as string[]);

test("Slides: a turned view stays with its slide through typing and going to other slides, and is undone", async ({ page }) => {
  await makeTalk(page);
  await expect.poll(async () => (await savedViews(page)).length).toBe(2);
  const before = await savedViews(page);
  await turn(page);
  await page.waitForTimeout(600);
  expect(await savedViews(page)).toEqual(before);
  await press(page, "Move the camera");
  await expect(page.locator(".slideStage.is-steering")).toBeVisible();
  await expect(page.getByRole("button", { name: "Move the camera of slide 2" })).toHaveAttribute("aria-pressed", "true");
  await press(page, "Done");
  await expect(page.locator(".slideStage.is-steering")).toHaveCount(0);
  await press(page, "Move the camera of slide 2");
  await turn(page);
  // pressed while the view may still be gliding
  await addText(page);
  await expect(page.locator(".slideStage.is-steering")).toHaveCount(0);
  await page.keyboard.type("Seen from the side");
  await page.keyboard.press("Escape");
  await press(page, "Slide 2");
  await expect.poll(async () => (await savedViews(page))[1]).not.toBe(before[1]);
  const turned = await savedViews(page);
  expect(turned[0]).toBe(before[0]);

  await press(page, "Slide 1");
  await press(page, "Slide 2");
  await expectWords(page, ["Seen from the side"]);
  await page.waitForTimeout(1000);
  expect(await savedViews(page)).toEqual(turned);

  await press(page, "Undo (⌘Z)");
  await expect(texts(page)).toHaveCount(0);
  await press(page, "Undo (⌘Z)");
  await expect.poll(() => savedViews(page)).toEqual(before);
});

test("Slides: a view turned by hand leaves the next slide's view where it is", async ({ page }) => {
  await makeTalk(page);
  await expect.poll(async () => (await savedViews(page)).length).toBe(2);
  const before = await savedViews(page);
  await press(page, "Move the camera of slide 2");
  await turn(page);
  await press(page, "Done");
  await expect.poll(async () => (await savedViews(page))[1]).not.toBe(before[1]);

  await press(page, "Slide 1");
  await press(page, "Move the camera of slide 1");
  await page.waitForTimeout(500);
  // a new slide takes the view on screen
  await press(page, "Add slide");
  await expect.poll(async () => (await savedViews(page)).length).toBe(3);
  const [first, added] = (await savedViews(page)).map((view) => view.split(",").map(Number));
  expect(Math.hypot(...first.map((mm, axis) => mm - added[axis]))).toBeLessThan(3);
});

test("Slides: a talk opens on words, and each slide shows the setup or not", async ({ page }) => {
  await page.goto("builder/slides/");
  await page.locator(".slidesDock__strip").click();
  const setup = page.locator(".slideStage canvas").first();
  await expect(setup).toHaveCSS("opacity", "0");
  await press(page, "Add a title");
  await page.keyboard.type("My talk");
  await page.keyboard.press("Escape");
  await expectWords(page, ["My talk"]);
  await expect(page.getByRole("button", { name: "Move the camera of slide 1" })).toHaveCount(0);

  await press(page, "Add slide");
  await expect(setup).toHaveCSS("opacity", "1");
  await expect(page.getByRole("button", { name: "Move the camera of slide 2" })).toBeVisible();
  await expect.poll(async () => (await savedViews(page)).length).toBe(2);
  const before = await savedViews(page);
  await pickLayout(page, "Words only");
  await expect(setup).toHaveCSS("opacity", "0");
  await pickLayout(page, "Setup");
  await expect(setup).toHaveCSS("opacity", "1");
  await page.waitForTimeout(600);
  expect(await savedViews(page)).toEqual(before);

  await page.reload();
  await expect(setup).toHaveCSS("opacity", "0");
  await press(page, "Slide 2");
  await expect(setup).toHaveCSS("opacity", "1");
});

test("Slides: words stay in their half, added there, typed on, or there before the split", async ({ page }) => {
  const long = "these words go on and on and would run across the whole slide if nothing held them";
  await makeTalk(page);
  await goToSlide(page, 1);
  await texts(page).nth(1).click();
  await texts(page).nth(1).click();
  await page.keyboard.type(` ${long}`);
  await page.keyboard.press("Escape");
  await pickLayout(page, "Side by side");
  const stage = (await page.locator(".slideStage").boundingBox())!;
  const middle = stage.x + stage.width / 2;
  // what ran across the slide went beside the setup, which took the left half
  await expect.poll(async () => (await texts(page).nth(1).boundingBox())!.x).toBeGreaterThan(middle);

  await addText(page);
  await page.keyboard.type(long);
  const typed = page.locator(".slideText.is-editing");
  const inRightHalf = async (box: { x: number; width: number }) => {
    expect(box.x).toBeGreaterThan(middle);
    expect(box.x + box.width).toBeLessThan(stage.x + stage.width);
  };
  await inRightHalf((await typed.boundingBox())!);
  await page.keyboard.press("Escape");
  await expect(texts(page)).toHaveCount(3);
  await inRightHalf((await texts(page).nth(2).boundingBox())!);

  // a short text from before the split has no width of its own, and is typed on
  const title = texts(page).first();
  await title.click();
  await title.click();
  await page.keyboard.type(` ${long}`);
  await expect.poll(async () => { const box = (await typed.boundingBox())!; return box.x + box.width; }).toBeLessThan(middle);
  await page.keyboard.press("Escape");
  const box = (await title.boundingBox())!;
  expect(box.x + box.width).toBeLessThan(middle + 1);
});

test("Slides: a slide is split in two halves, and an empty half offers what can go there", async ({ page }) => {
  await page.goto("builder/slides/");
  await expect(page.locator("canvas").first()).toBeVisible();
  await page.locator(".slidesDock__strip").click();
  await press(page, "Add slide");
  await pickLayout(page, "Side by side");
  await expect(page.locator(".slideHalf")).toHaveCount(2);

  const inHalf = (half: string, what: string) => page.getByRole("group", { name: half }).getByRole("button", { name: what }).click();
  await inHalf("Right half", "Setup");
  await inHalf("Left half", "Text");
  await page.keyboard.type("Half of the slide");
  await page.keyboard.press("Escape");
  await expect(page.locator(".slideHalf")).toHaveCount(0);
  const stage = (await page.locator(".slideStage").boundingBox())!;
  const words = (await texts(page).boundingBox())!;
  expect(words.x + words.width).toBeLessThan(stage.x + stage.width / 2);
  // the setup is drawn in the right half alone
  await expect(page.locator(".slideStage canvas").first()).toHaveCSS("clip-path", /^inset\(0(px|%) 0(px|%) 0(px|%) 50%\)$/);

  await pickLayout(page, "Top and bottom");
  await expect(page.locator(".slideStage canvas").first()).toHaveCSS("clip-path", /^inset\(50% 0(px|%) 0(px|%)( 0(px|%))?\)$/);
  await expect.poll(async () => { const box = (await texts(page).boundingBox())!; return box.y + box.height; }).toBeLessThan(stage.y + stage.height / 2);

  await pickLayout(page, "Setup");
  await expect(page.locator(".slideStage canvas").first()).toHaveCSS("clip-path", "none");
  await press(page, "Undo (⌘Z)");
  await page.reload();
  await expect(page.locator(".slideStage canvas").first()).toHaveCSS("clip-path", /^inset\(50%/);
});

const secondViews = (page: Page) => page.evaluate(() =>
  (JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").slides ?? []).map((slide: { secondView?: { positionMm: number[] } }) => slide.secondView?.positionMm.map(Math.round).join() ?? null) as (string | null)[]);

test("Slides: both halves show the setup, each from a view of its own", async ({ page }) => {
  await page.goto("builder/slides/");
  await expect(page.locator("canvas").first()).toBeVisible();
  await page.locator(".slidesDock__strip").click();
  await press(page, "Add slide");
  await pickLayout(page, "Setup");
  await pickLayout(page, "Side by side");
  const second = page.locator(".slideSecond");
  await expect(second).toBeHidden();
  await page.getByRole("group", { name: "Right half" }).getByRole("button", { name: "Setup" }).click();
  await expect(second).toBeVisible();
  await expect(page.getByRole("group", { name: "Right half" })).toHaveCount(0);
  await expect.poll(async () => (await secondViews(page))[0]).toMatch(/,/);
  const first = (await savedViews(page))[0];
  expect((await secondViews(page))[0]).toBe(first);

  // the button shows where the locked view was dragged, and the same drag then turns that half alone
  const stage = (await page.locator(".slideStage").boundingBox())!;
  const drag = async (x: number, button: "left" | "right") => {
    await page.mouse.move(stage.x + stage.width * x, stage.y + stage.height * 0.7);
    await page.mouse.down({ button });
    await page.mouse.move(stage.x + stage.width * (x - 0.1), stage.y + stage.height * 0.7, { steps: 4 });
    await page.mouse.up({ button });
  };
  await drag(0.8, "left");
  await press(page, "Move the camera");
  await drag(0.8, "right");
  await expect.poll(async () => (await secondViews(page))[0]).not.toBe(first);
  const turned = (await secondViews(page))[0];
  expect((await savedViews(page))[0]).toBe(first);

  // a drag in the other half turns that one at once
  await drag(0.4, "right");
  await expect.poll(async () => (await savedViews(page))[0]).not.toBe(first);
  expect((await secondViews(page))[0]).toBe(turned);
  await page.keyboard.press("Escape");

  await pickLayout(page, "Setup");
  await expect(second).toBeHidden({ timeout: 30_000 });
  await expect.poll(async () => (await secondViews(page))[0]).toBeNull();
});

test("Slides: a text starts where the slide is pressed, and a formula goes in among the parts", async ({ page }) => {
  await makeTalk(page);
  const stage = (await page.locator(".slideStage").boundingBox())!;
  await press(page, "Add");
  await page.getByRole("menuitem", { name: "Text" }).click();
  await expect(page.getByText("Press where the text should start")).toBeVisible();
  const at = { x: stage.x + stage.width * 0.4, y: stage.y + stage.height * 0.3 };
  await page.mouse.click(at.x, at.y);
  await expect(page.getByText("Press where the text should start")).toHaveCount(0);
  await page.keyboard.type("here");
  await page.keyboard.press("Escape");
  const box = (await texts(page).first().boundingBox())!;
  expect(Math.abs(box.x - at.x)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - at.y)).toBeLessThan(2);

  await page.keyboard.press("Escape");
  await page.mouse.dblclick(stage.x + stage.width * 0.2, stage.y + stage.height * 0.6);
  await page.keyboard.type("$\\frac{a}{b}$");
  await page.keyboard.press("Escape");
  await expect(texts(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Depth: In front", exact: true }).click();
  // its letters are drawn in the scene, and so are those of a text without a formula
  await expect(texts(page).nth(1)).toHaveClass(/is-inScene/);
  await texts(page).first().click();
  await page.getByRole("button", { name: "Depth: In front", exact: true }).click();
  await expect(texts(page).first()).toHaveClass(/is-inScene/);
});

test("Slides: words change like pages, and what is on both slides stays", async ({ page }) => {
  const slide = (id: string, words: string) => ({ id, layout: "words", view: { positionMm: [620, 620, 1250], targetMm: [30, 45, 0], aspect: 1.7 }, texts: [
    { id: `${id}-title`, text: "Title", x: 0, y: 0, size: 58 }, { id: `${id}-words`, text: words, x: 0, y: 1, size: 28 },
  ], pictures: [] });
  await page.addInitScript((slides) => localStorage.setItem("quop.builder.scene.v1", JSON.stringify({ version: 36, components: [], beams: [], connections: [], frames: [], groups: [], slides })), [slide("a", "Before"), slide("b", "After")]);
  await page.goto("builder/slides/");
  await press(page, "Present");
  await expectWords(page, ["Title", "Before"]);
  // noted by the page itself: on a slow machine the change is over before a test can look
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      const parts = [...document.querySelectorAll(".slideChange > div")].map((part) => part.textContent);
      if (!parts.length) return;
      document.body.dataset.change = parts.join();
      observer.disconnect();
    }).observe(document.body, { subtree: true, childList: true });
  });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("body")).toHaveAttribute("data-change", "Title,Before,After");
  await expect(page.locator(".slideChange")).toHaveCount(0);
  await expectWords(page, ["Title", "After"]);
});

test("Slides: a text is pushed behind the parts, turned by hand and by its degrees, and undone", async ({ page }) => {
  await makeTalk(page);
  await goToSlide(page, 1);
  const title = texts(page).first();
  await title.click();
  const depth = page.getByRole("button", { name: /^Depth:/ });
  const turn = page.getByRole("button", { name: /^Rotation:/ });
  await expect(depth).toHaveAccessibleName("Depth: In front");
  await depth.click();
  await expect(depth).toHaveAccessibleName("Depth: Behind");
  await expect(title).toHaveClass(/is-inScene/);

  const drag = async (handle: typeof depth, dx: number, dy: number) => {
    const box = (await handle.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  };
  await drag(depth, 0, 120);
  await expect(depth).toHaveAccessibleName("Depth: Among the parts");
  await drag(depth, 0, 500);
  await expect(depth).toHaveAccessibleName("Depth: In front");
  await expect(title).not.toHaveClass(/is-inScene/);
  await press(page, "Undo (⌘Z)");
  await expect(depth).toHaveAccessibleName("Depth: Among the parts");

  await drag(turn, 0, 60);
  await expect(turn).toHaveAccessibleName(/^Rotation: [1-9]\d*°$/);
  await turn.click();
  await page.keyboard.type("335");
  await page.keyboard.press("Enter");
  await expect(turn).toHaveAccessibleName("Rotation: -25°");

  // the corner that isn't dragged stays where it is, turned or not
  const corner = () => title.evaluate((element) => {
    const mark = element.appendChild(document.createElement("i"));
    mark.style.cssText = "position: absolute; left: 0; top: 0";
    const { left, top } = mark.getBoundingClientRect();
    mark.remove();
    return [left, top];
  });
  const before = await corner();
  await drag(page.locator(".slideText__handle.is-corner"), -40, 20);
  const after = await corner();
  expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(1.5);

  await page.reload();
  await expect(texts(page).first()).toHaveClass(/is-inScene/);
});

test("Slides: the talk's font is chosen once, kept, and used for every text", async ({ page }) => {
  await makeTalk(page);
  await goToSlide(page, 1);
  const family = () => texts(page).first().evaluate((text) => getComputedStyle(text).fontFamily.split(",")[0].replaceAll('"', ""));
  await press(page, "Font: Gillius");
  await page.getByRole("menuitemradio", { name: "CMU Serif" }).click();
  await expect.poll(family).toBe("Slide CMU");
  await expect.poll(() => page.evaluate(() => [...document.fonts].some((font) => font.family.includes("Slide CMU") && font.status === "loaded"))).toBe(true);

  await page.reload();
  await expect(page.getByRole("button", { name: "Font: CMU Serif" })).toBeVisible();
  await goToSlide(page, 1);
  await expect.poll(family).toBe("Slide CMU");
  await press(page, "Font: CMU Serif");
  await page.getByRole("menuitemradio", { name: "Gillius" }).click();
  await expect.poll(family).not.toBe("Slide CMU");
});

test("Slides: a press on the table ends typing, keeps the words and leaves the view", async ({ page }) => {
  await makeTalk(page);
  await expect.poll(async () => (await savedViews(page)).length).toBe(2);
  const before = await savedViews(page);
  await addText(page);
  await page.keyboard.type("Kept");
  const stage = (await page.locator("canvas").first().boundingBox())!;
  await page.mouse.click(stage.x + stage.width * 0.8, stage.y + stage.height * 0.8);
  await expectWords(page, ["Kept"]);
  await expect(page.locator(".is-editing")).toHaveCount(0);
  await page.waitForTimeout(1000);
  expect(await savedViews(page)).toEqual(before);
});

test("Slides: a second text is added straight after typing the first", async ({ page }) => {
  await page.goto("builder/slides/");
  await page.locator(".slidesDock__strip").click();
  await press(page, "Add slide");
  await addText(page);
  await page.keyboard.type("One");
  await addText(page);
  await page.keyboard.type("Two");
  await page.keyboard.press("Escape");
  await expectWords(page, ["One", "Two"]);
  const [one, two] = [(await texts(page).nth(0).boundingBox())!, (await texts(page).nth(1).boundingBox())!];
  expect(two.y).toBeGreaterThan(one.y + one.height);
});

test("Slides: a formula is typed in a text, shown as it is typed, and changed later", async ({ page }) => {
  await makeTalk(page);
  await addText(page);
  const box = page.locator(".slideSource");
  await page.keyboard.type("near ");
  await expect(box).toHaveCount(0);
  await page.keyboard.type("$\\omega_0$ it peaks");
  await expect(box).toHaveValue("near $\\omega_0$ it peaks");
  await expect(texts(page).locator(".katex")).toHaveCount(1);
  // a press on the formula itself keeps the box open
  await texts(page).locator(".katex").click();
  await expect(box).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").slides?.[1]?.texts.map(({ text }: { text: string }) => text));
  await expect.poll(saved).toEqual(["near $\\omega_0$ it peaks"]);

  await texts(page).click();
  await expect(box).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("$\\frac{1}{2}$");
  await page.locator("canvas").first().click({ position: { x: 20, y: 300 } });
  await expect(box).toHaveCount(0);
  await expect.poll(saved).toEqual(["$\\frac{1}{2}$"]);
  await press(page, "Undo (⌘Z)");
  await expect.poll(saved).toEqual(["near $\\omega_0$ it peaks"]);
  await press(page, "Present");
  await expect(texts(page).locator(".katex")).toHaveCount(1);
});

test("Slides: Markdown is drawn as it is typed, goes on with a list, and goes in among the parts", async ({ page }) => {
  await makeTalk(page);
  await addText(page);
  await page.keyboard.type("**Two** *ways*");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("a*b*c");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("```python");
  await page.keyboard.press("Enter");
  await page.keyboard.type("for x in y:");
  await page.keyboard.press("Escape");
  const text = texts(page).first();
  await expect(text.locator(".mdLine b")).toHaveText("Two");
  await expect(text.locator("i")).toHaveText("ways");
  await expect(text.locator(".mdItem")).toHaveCount(2);
  await expect(text).toContainText("a*b*c");
  await expect(text.locator(".mdCode")).toHaveText("for x in y:");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").slides?.[1]?.texts[0]?.text))
    .toBe("**Two** *ways*\n- one\n- a*b*c\n```python\nfor x in y:\n```");

  await page.getByRole("button", { name: "Depth: In front", exact: true }).click();
  await expect(text).toHaveClass(/is-inScene/);

  // typed on, its words are where they were; one undo takes back one key
  await text.click();
  await page.keyboard.press("Enter");
  await page.keyboard.type("!");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("Escape");
  await expect(text.locator(".mdCode")).toHaveText("for x in y:");
});

test("Slides: a slide is deleted while a text is selected, and by the Delete key once none is", async ({ page }) => {
  await makeTalk(page);
  await goToSlide(page, 1);
  await texts(page).nth(1).click();
  await page.keyboard.press("Delete");
  await expectWords(page, ["One laser goes"]);
  await texts(page).nth(0).click();
  await press(page, "Delete slide 1");
  const thumbs = page.locator(".slidesThumb");
  await expect(thumbs).toHaveCount(1);
  await expect(texts(page)).toHaveCount(0);
  await press(page, "Undo (⌘Z)");
  await expect(thumbs).toHaveCount(2);
  await page.keyboard.press("Delete");
  await expect(thumbs).toHaveCount(1);
});

test("Slides: a dragged thumbnail moves its slide, by mouse, key and a held finger", async ({ page }) => {
  await makeTalk(page);
  const order = () => page.locator(".slidesThumb__picture").allTextContents();
  const middle = async (place: number) => {
    const box = (await page.locator(".slidesThumb").nth(place).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  expect(await order()).toEqual(["One laser goestwo ways", ""]);
  const [first, second] = [await middle(0), await middle(1)];
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await page.mouse.move(second.x, second.y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(order).toEqual(["", "One laser goestwo ways"]);
  await expect(page.getByRole("button", { name: "Slide 2", exact: true })).toHaveAttribute("aria-current", "true");

  await page.getByRole("button", { name: "Slide 2", exact: true }).focus();
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(order).toEqual(["One laser goestwo ways", ""]);

  const finger = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: { x: number; y: number }) =>
    finger.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
  await touch("touchStart", first);
  await expect(page.locator(".slidesStrip .is-lifted")).toHaveCount(1);
  for (const part of [0.3, 0.6, 1]) await touch("touchMove", { x: first.x + (second.x - first.x) * part, y: first.y });
  await touch("touchEnd");
  await expect.poll(order).toEqual(["", "One laser goestwo ways"]);
});

test("Slides: a text is resized by its corner and wrapped by its side, from its top left", async ({ page }) => {
  await makeTalk(page);
  await goToSlide(page, 1);
  const second = texts(page).nth(1);
  await second.click();
  const fontPx = () => second.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
  const pull = async (handle: string, dx: number, dy: number) => {
    const box = (await page.locator(handle).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 4 });
    await page.mouse.up();
  };
  // away from the bottom, where it has room to grow
  const start = (await second.boundingBox())!;
  await page.mouse.move(start.x + 10, start.y + 10);
  await page.mouse.down();
  await page.mouse.move(start.x + 60, start.y - 190, { steps: 4 });
  await page.mouse.up();

  const before = (await second.boundingBox())!;
  const font = await fontPx();
  await pull(".slideText__handle.is-corner", before.width, before.height);
  const grown = (await second.boundingBox())!;
  expect((await fontPx()) / font).toBeCloseTo(2, 1);
  expect(grown.width / before.width).toBeCloseTo(2, 1);
  expect(Math.hypot(grown.x - before.x, grown.y - before.y)).toBeLessThan(1);

  await pull(".slideText__handle.is-edge", -grown.width * 0.4, 0);
  const wrapped = (await second.boundingBox())!;
  expect(wrapped.width / grown.width).toBeCloseTo(0.6, 1);
  expect(wrapped.height).toBeGreaterThan(grown.height * 1.8);
  expect(Math.hypot(wrapped.x - grown.x, wrapped.y - grown.y)).toBeLessThan(1);

  await press(page, "Undo (⌘Z)");
  await press(page, "Undo (⌘Z)");
  expect(await fontPx()).toBeCloseTo(font, 1);
});

test("Slides: a talk is presented with the arrow keys, and its ring is whole on the last slide", async ({ page }) => {
  await makeTalk(page);
  await goToSlide(page, 1);
  await press(page, "Present");
  const ring = page.locator(".slideRing");
  const left = () => page.locator(".slideRing__done").getAttribute("stroke-dashoffset");
  await expect(ring).toHaveAccessibleName("Slide 1 of 2");
  expect(Number(await left())).toBe(0.5);
  await expect(page.getByRole("button", { name: "Add slide" })).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(ring).toHaveAccessibleName("Slide 2 of 2");
  expect(Number(await left())).toBe(0);
  await page.keyboard.press("ArrowRight");
  await expect(ring).toHaveAccessibleName("Slide 2 of 2");
  await page.keyboard.press("PageUp");
  await expectWords(page, ["One laser goes", "two ways"]);
  await page.mouse.move(600, 400);
  await expect(page.getByRole("button", { name: "Stop presenting" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Add slide" })).toBeVisible();
});

test("Slides: a link opens the talk on a phone, which keeps its own setup", async ({ page, browser }) => {
  await makeTalk(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { (window as unknown as { copied: string }).copied = text; } } });
  });
  await press(page, "Share");
  await page.getByRole("menuitem", { name: "Copy link" }).click();
  const link = await page.evaluate(() => (window as unknown as { copied: string }).copied);

  const phone = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const visitor = await phone.newPage();
  const own = JSON.stringify({ version: 33, components: [{ id: "lens-1", type: "lens", position: [0, 100, 0] }], beams: [], connections: [], frames: [], groups: [] });
  await visitor.addInitScript((setup) => {
    if (!localStorage.getItem("quop.builder.scene.v1")) localStorage.setItem("quop.builder.scene.v1", setup);
  }, own);
  await visitor.goto(link);
  const ring = visitor.locator(".slideRing");
  await expect(ring).toHaveAccessibleName("Slide 1 of 2");
  await visitor.touchscreen.tap(370, 400);
  await expect(ring).toHaveAccessibleName("Slide 2 of 2");
  await visitor.touchscreen.tap(20, 400);
  await expect(ring).toHaveAccessibleName("Slide 1 of 2");
  const stop = visitor.getByRole("button", { name: "Stop presenting" });
  const { x, y, width, height } = (await stop.boundingBox())!;
  // the buttons leave again after a rest, which a slow machine can outlast, so press again as a person would
  await expect(async () => {
    if (await stop.count()) {
      await visitor.touchscreen.tap(195, 400);
      await visitor.touchscreen.tap(x + width / 2, y + height / 2);
    }
    await expect(stop).toHaveCount(0, { timeout: 2000 });
  }).toPass();
  await visitor.getByRole("button", { name: "Keep mine" }).tap();
  const kept = await visitor.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1")!));
  expect(kept.components.map(({ id }: { id: string }) => id)).toEqual(["lens-1"]);
  expect(kept.slides).toBeUndefined();
  await phone.close();
});

test("Slides: the Tabletop keeps the slides, and a part it takes away leaves them", async ({ page }) => {
  await makeTalk(page);
  await expect(page.locator(".builderLabel")).toHaveCount(0);
  await press(page, "Show the parts' names");
  await press(page, "Slides");
  await page.getByRole("menuitemradio", { name: "Select" }).click();
  await expect(page).toHaveURL(/tabletop\/$/);
  // Slides stays on screen, names and all, until the Tabletop is ready
  await expect(page.getByRole("toolbar", { name: "Tabletop status" })).toBeVisible();
  await expect(page.locator(".builderLabel").first()).toBeVisible();
  const names = await page.locator(".builderLabel").count();
  await page.locator(".builderLabel", { hasText: "Laser" }).click();
  await page.keyboard.press("Delete");
  await expect(page.locator(".builderLabel")).toHaveCount(names - 1);
  await page.goto("builder/slides/");
  await expect(page.getByRole("button", { name: "Slide 2", exact: true })).toBeVisible();
  await expectWords(page, ["One laser goes", "two ways"]);
  await expect(page.locator(".builderLabel")).toHaveCount(names - 1);
});

test("Slides: a slide added just before leaving for the Tabletop is kept", async ({ page }) => {
  await makeTalk(page);
  // sooner than the autosave
  await page.evaluate(async () => {
    const press = async (selector: string) => {
      document.querySelector<HTMLElement>(selector)!.click();
      await new Promise((done) => setTimeout(done));
    };
    await press(".builderStatusBar__mode button");
    await press('[aria-label="Add slide"]');
    await press('#builder-mode-menu [aria-checked="false"]');
  });
  await expect(page).toHaveURL(/tabletop\/$/);
  await expect(page.locator(".builderLabel").first()).toBeVisible();
  await page.goto("builder/slides/");
  await expect(page.getByRole("button", { name: "Slide 3", exact: true })).toBeVisible();
});

test("Slides: a tab beside the Tabletop's shows what is changed there", async ({ page, context }) => {
  await makeTalk(page);
  await press(page, "Show the parts' names");
  const tabletop = await context.newPage();
  await tabletop.goto("builder/tabletop/");
  await expect(tabletop.locator(".builderLabel").first()).toBeVisible();
  const names = await tabletop.locator(".builderLabel").count();
  await tabletop.locator(".builderLabel", { hasText: "Laser" }).click();
  await tabletop.keyboard.press("Delete");
  await expect(tabletop.locator(".builderLabel")).toHaveCount(names - 1);
  await expect(page.locator(".builderLabel")).toHaveCount(names - 1);
  await expect(page.getByRole("button", { name: "Slide 2", exact: true })).toBeVisible();
});

test("Slides: the Tabletop's Select button leads here, and the strip opens under the pointer or stays open", async ({ page }) => {
  await page.goto("builder/tabletop/");
  await press(page, "Select");
  await page.getByRole("menuitemradio", { name: "Slides" }).click();
  await expect(page).toHaveURL(/slides\/$/);
  const tray = page.locator(".slidesDock__tray");
  const strip = page.locator(".slidesDock__strip");
  // Station's blue, then Space's yellow, on the strip and on Present
  const bar = page.locator(".slidesDock__bar");
  await expect(bar).toHaveCSS("background-color", "rgb(26, 95, 180)");
  await page.getByRole("button", { name: "Theme: Station" }).click();
  await page.getByRole("menuitemradio", { name: "Space" }).click();
  await expect(bar).toHaveCSS("background-color", "rgb(255, 210, 63)");
  await expect(page.getByRole("button", { name: "Present" })).toHaveCSS("color", "rgb(0, 0, 0)");
  await page.mouse.move(600, 300);
  await expect(tray).toHaveCSS("height", "0px");
  await strip.hover();
  await expect(tray).toHaveCSS("height", "112px");
  await page.mouse.move(600, 300);
  await expect(tray).toHaveCSS("height", "0px");
  await strip.click();
  await page.mouse.move(600, 300);
  await page.reload();
  await expect(tray).toHaveCSS("height", "112px");
});

const pictures = (page: Page) => page.locator(".slideStage .slidePicture:not(.slidePicture__grips)");

/** Pastes or drops a picture drawn on the spot, as wide as it is told. */
async function givePicture(page: Page, how: "paste" | "drop", { widthPx = 300, at = { x: 0, y: 0 } } = {}) {
  await page.evaluate(async ({ kind, width, x, y }) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = width / 2;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "teal";
    pen.fillRect(0, 0, width, width / 2);
    const picture = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)));
    const data = new DataTransfer();
    data.items.add(new File([picture], "plot.png", { type: "image/png" }));
    if (kind === "paste") document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    else document.querySelector(".slideStage")!.dispatchEvent(new DragEvent("drop", { dataTransfer: data, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, { kind: how, width: widthPx, ...at });
}

test("Slides: a picture is pasted, moved, resized, deleted and undone, and is still there after a reload", async ({ page }) => {
  await page.goto("builder/slides/");
  await page.locator(".slidesDock__strip").click();
  await expect(page.getByRole("button", { name: "Add slide" })).toBeEnabled();
  await givePicture(page, "paste", { widthPx: 4000 });
  const picture = pictures(page);
  await expect(picture.locator("img")).toBeVisible();
  await expect(page.locator(".slidesThumb .slidePicture img")).toBeVisible();
  expect(await picture.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeLessThanOrEqual(4000);

  const start = (await picture.boundingBox())!;
  expect(start.width / start.height).toBeCloseTo(2, 1);
  const drag = async (from: { x: number; y: number }, dx: number, dy: number) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
    await page.mouse.up();
  };
  await drag({ x: start.x + 40, y: start.y + 40 }, -150, -90);
  const moved = (await picture.boundingBox())!;
  expect(Math.hypot(moved.x - start.x + 150, moved.y - start.y + 90)).toBeLessThan(12);
  await drag({ x: moved.x + moved.width, y: moved.y + moved.height }, moved.width / 2, moved.height / 2);
  const grown = (await picture.boundingBox())!;
  expect(grown.width / moved.width).toBeCloseTo(1.5, 1);
  expect(grown.width / grown.height).toBeCloseTo(2, 1);
  expect(Math.hypot(grown.x - moved.x, grown.y - moved.y)).toBeLessThan(1);

  await page.keyboard.press("Delete");
  await expect(picture).toHaveCount(0);
  await expect(page.locator(".slidesThumb")).toHaveCount(1);
  await press(page, "Undo (⌘Z)");
  await expect(picture.locator("img")).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("quop.builder.scene.v1") ?? "{}").slides?.[0].pictures.length)).toBe(1);
  await page.reload();
  await expect(picture.locator("img")).toBeVisible();
  await press(page, "Present");
  await expect(picture.locator("img")).toBeVisible();
});

test("Slides: a dropped picture lands under the pointer, and travels in the .json but not in a link", async ({ page, browser }) => {
  await makeTalk(page);
  const stage = (await page.locator(".slideStage").boundingBox())!;
  const at = { x: stage.x + stage.width * 0.6, y: stage.y + stage.height * 0.5 };
  await givePicture(page, "drop", { at });
  await expect(pictures(page).locator("img")).toBeVisible();
  const box = (await pictures(page).boundingBox())!;
  expect(Math.hypot(box.x + box.width / 2 - at.x, box.y + box.height / 2 - at.y)).toBeLessThan(2);

  await press(page, "Share");
  await expect(page.getByText("A link leaves the pictures out")).toBeVisible();
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: ".json" }).click();
  const file = await (await downloading).path();

  const elsewhere = await browser.newContext({ reducedMotion: "reduce" });
  const visitor = await elsewhere.newPage();
  await visitor.goto("builder/tabletop/");
  await visitor.getByRole("button", { name: "Got it" }).click();
  await visitor.getByRole("button", { name: "QUOP" }).click();
  await visitor.getByRole("menuitem", { name: ".json" }).click();
  await visitor.locator('.builderJson input[type="file"]').setInputFiles({ name: "talk.json", mimeType: "application/json", buffer: await readFile(file) });
  await visitor.getByRole("button", { name: "Replace the table" }).click();
  await expect(visitor.getByText("Opened talk.json.")).toBeVisible();
  await visitor.goto("builder/slides/");
  await visitor.locator(".slidesDock__strip").click();
  await press(visitor, "Slide 2");
  await expect(pictures(visitor).locator("img")).toBeVisible();
  await elsewhere.close();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

  test("Slides: a picture is picked from the phone, and the text's buttons act on it", async ({ page }) => {
    await page.goto("builder/slides/");
    await press(page, "Add slide");
    const choosing = page.waitForEvent("filechooser");
    await press(page, "Add picture");
    const dot = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><circle cx="50" cy="50" r="40" fill="teal"/></svg>';
    await (await choosing).setFiles({ name: "dot.svg", mimeType: "image/svg+xml", buffer: Buffer.from(dot) });
    await expect(pictures(page).locator("img")).toBeVisible();
    const before = (await pictures(page).boundingBox())!;
    await press(page, "Smaller");
    expect((await pictures(page).boundingBox())!.width).toBeLessThan(before.width);
    await press(page, "Delete picture");
    await expect(pictures(page)).toHaveCount(0);
  });
});
