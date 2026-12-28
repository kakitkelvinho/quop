import { expect, test as base, type Locator } from "@playwright/test";

/**
 * Playwright's `test`, with two checks added to every test: the page shows
 * the mode of the project being run (light or dark, see
 * playwright.config.ts), and nothing on the page threw an error.
 */
export const test = base.extend<{ pageChecks: void }>({
  pageChecks: [
    async ({ page }, use, testInfo) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await use();
      await expect(page.locator("html")).toHaveAttribute("data-mode", testInfo.project.name);
      expect(errors, "errors thrown on the page").toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Where a part stands on screen, its label's foot, once the camera has come to
 * rest: on a slow machine it can still be gliding when the next click is sent.
 */
export function footOnceStill(label: Locator) {
  return label.evaluate(async (element) => {
    const foot = () => {
      const callout = element.closest(".builderCallout")?.getBoundingClientRect();
      if (callout) return { x: callout.left, y: callout.top };
      // a cable's name has no callout: its transform lifts it off the cable
      const { left, top, width, height } = element.getBoundingClientRect();
      const liftPx = -new DOMMatrix(getComputedStyle(element).transform).m42;
      return { x: left + width / 2, y: top + height / 2 + liftPx };
    };
    const STILL_MS = 300;
    const STILL_FRAMES = 5;
    let last = foot();
    let since = performance.now();
    for (let frames = 0; frames < STILL_FRAMES || performance.now() - since < STILL_MS; frames++) {
      await new Promise(requestAnimationFrame);
      const next = foot();
      if (next.x !== last.x || next.y !== last.y) {
        last = next;
        since = performance.now();
        frames = 0;
      }
    }
    return last;
  });
}

export { expect };
