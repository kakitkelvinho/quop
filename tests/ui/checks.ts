import { expect, test as base, type Locator, type Page } from "@playwright/test";

type NotedMessages = { messages?: string[] };

/** Runs in the page: notes every message the Tabletop's status bar shows. */
function noteMessages() {
  const messages: string[] = ((window as NotedMessages).messages = []);
  new MutationObserver(() => {
    const message = document.querySelector(".builderStatusBar__message")?.textContent;
    if (message && message !== messages.at(-1)) messages.push(message);
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

/**
 * The status bar's message that matches, once it has shown. A message goes after
 * 4 s, so on a slow machine it can be gone before a test looks at the bar itself.
 */
export async function shownMessage(page: Page, message: RegExp): Promise<string> {
  const noted = () => page.evaluate(() => (window as NotedMessages).messages ?? []);
  await expect.poll(async () => (await noted()).join("\n"), "the status bar's messages").toMatch(message);
  return (await noted()).findLast((text) => message.test(text))!;
}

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
      await page.addInitScript(noteMessages);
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
