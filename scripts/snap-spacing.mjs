// Snap padding/margin/gap literals in CSS onto the --space-* scale.
// Usage: node scripts/snap-spacing.mjs [--write]   (dry run by default)
// Values between two steps ("by role") are left alone and listed.
import fs from "node:fs";
import path from "node:path";

const files = ["src/app/globals.css", "src/app/builder/thinfilm/thinfilm.css",
  "src/app/notes/harmonic-oscillator/harmonic-oscillator.css",
  "src/app/builder/tabletop/builder-theme-blueprint.css"];

// px → token step. Ranges from the handoff's mapping table.
const clear = [[4, 5, 1], [6.4, 8.8, 2], [10.4, 12.8, 3], [14.4, 18, 4],
  [20.8, 25.6, 5], [28.8, 32, 6], [41.6, 48, 7], [60.8, 65.6, 8], [88, 96, 9], [115.2, 115.2, 10]];
const step = (px) => clear.find(([a, b]) => px >= a - 1e-6 && px <= b + 1e-6)?.[2];

const decl = /(?<![\w-])((?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?)\s*:\s*([^;{}]+);/g;
const lit = /(-?)(\d*\.?\d+)(rem|px)\b/g;
const write = process.argv.includes("--write");
const report = { snapped: 0, byRole: [], exempt: 0 };

for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  const out = src.replace(decl, (whole, prop, value) => {
    if (/clamp\(|min\(|max\(/.test(value)) {       // layout dimensions: leave the whole line
      report.byRole.push(`${f}: ${prop}: ${value.trim()}  (contains clamp/min/max: check by hand)`);
      return whole;
    }
    const v = value.replace(lit, (m, sign, n, unit) => {
      const px = parseFloat(n) * (unit === "rem" ? 16 : 1);
      if (px === 0 || px < 4 || px > 128) { report.exempt++; return m; }
      const s = step(px);
      if (!s) { report.byRole.push(`${f}: ${prop}: ${value.trim()}`); return m; }
      report.snapped++;
      return sign ? `calc(-1 * var(--space-${s}))` : `var(--space-${s})`;
    });
    return `${prop}: ${v};`;
  });
  if (write && out !== src) fs.writeFileSync(f, out);
}
console.log(`snapped ${report.snapped}, exempt ${report.exempt}, by-role lines ${report.byRole.length}`);
fs.writeFileSync("spacing-by-role.txt", [...new Set(report.byRole)].join("\n") + "\n");
console.log("by-role list → spacing-by-role.txt");
