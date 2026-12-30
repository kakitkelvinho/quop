import { defineConfig } from "@playwright/test";

import nextConfig from "./next.config";

// The tests open the static export in out/, the same files GitHub Pages
// serves. `npm run test:ui` builds it first. On GitHub Actions next.config.ts
// builds under /quop, so the server and the tests use that path too.
const basePath = nextConfig.basePath ?? "";
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);

export default defineConfig({
  testDir: "tests/ui",
  // CI fails if a test.only was left in
  forbidOnly: !!process.env.CI,
  // The Tabletop draws in software WebGL (swiftshader), which takes whole
  // cores: two workers starve each other and the slower tests time out.
  workers: 1,
  // One limit for every test. Software WebGL runs up to three times slower on
  // some CI runners than on others: the slowest test has taken 32 s and 96 s.
  timeout: 180_000,
  // progress in the terminal, and a report with screenshot diffs in playwright-report/
  reporter: [["list"], ["html", { open: "never" }]],
  expect: {
    // software-drawn screenshots of long pages can take a while
    timeout: 30_000,
    // A pixel counts as changed when its colour moves by more than
    // `threshold` (0 to 1; Playwright's default is 0.2), and a screenshot
    // may have at most 0.1% of its pixels changed. Loose enough for text
    // anti-aliasing, tight enough that recolouring one nav tab fails.
    toHaveScreenshot: { threshold: 0.1, maxDiffPixelRatio: 0.001, animations: "disabled" },
  },
  use: {
    browserName: "chromium",
    launchOptions: {
      args: [
        // Draw WebGL (the Builder's 3D table) in software. Without this, every
        // screenshot taken in the same browser after the Builder test fails.
        "--use-angle=swiftshader",
        // Draw everything but WebGL on the CPU: the software GPU garbles
        // masked icons, such as the Tabletop's switched-off Show icons.
        "--disable-gpu-rasterization",
        // Draw text the same whatever the machine's font settings, so the
        // screenshots made on one Linux match those made on another.
        "--font-render-hinting=none",
      ],
    },
    baseURL: `http://localhost:${port}${basePath}/`,
    viewport: { width: 1280, height: 900 },
    // the homepage's chalk and scroll animations hold still when motion is reduced
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  // Every test runs in dark mode, the one used most. Only tests whose result depends on the mode
  // (screenshots, colours, the saved mode) also run in light: running the rest
  // twice doubled CI's time.
  // The site follows the system's mode until someone picks one, so colorScheme
  // sets html[data-mode].
  projects: [
    { name: "light", grep: /@bothModes/, use: { colorScheme: "light" } },
    { name: "dark", use: { colorScheme: "dark" } },
  ],
  webServer: {
    command: "node scripts/serve-out.mjs",
    env: { PORT: String(port), BASE_PATH: basePath },
    url: `http://localhost:${port}${basePath}/`,
    reuseExistingServer: !process.env.CI,
  },
});
