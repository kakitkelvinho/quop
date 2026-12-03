---
name: add-note
description: Add a new note to QUOP's Notes section, or change one: an interactive physics page with a live animation, response plots and a Markdown derivation, in the house pattern the harmonic oscillator note set. Use whenever the user asks for a new note or interactive explainer, or to change a note's text, derivation, plots or animation.
user-invocable: true
argument-hint: "[the physics the note explains]"
---

# Adding a note

A note is a page to play with. The equation is the control panel, an animation shows the motion, plots show the response, and a Markdown dropdown derives it. The harmonic oscillator note is the reference: copy `src/app/notes/harmonic-oscillator/` and `src/components/notes/harmonic-oscillator/`, and read them before designing anything. Kelvin owns the physics and writes the derivation text himself.

## 1. Settle the content with Kelvin

Done when Kelvin has answered each of these.

- **Scope.** Which quantities and terms the note covers, and what it leaves out. Less is more: a short note that is right beats a complete one.
- **The equation.** Write it as it will appear at the top of the page, and fix every symbol with its definition and unit. Conventions carry into the code, the page and the derivation. In the reference note: `m ẍ + b ẋ + k x = F cos Ωt`, `γ = b/2m` is the half-width at half-maximum (full width `2γ`), `Q = ω₀/2γ` is a definition and the text says so.
- **Layout.** Default to the reference layout: equation beside the animation, a row of quantity cards, the plots, the derivation dropdown last. When the new content doesn't fit it, prototype variants behind `?variant=` (the `prototype` skill) and let Kelvin pick.

## 2. Physics, pure and tested

- Put all the maths in `physics.ts` as pure functions of the parameters and the term switches. The animation, the plots and the popover numbers all call it, so no component recomputes a formula.
- Test each formula against a hand-checked value, and test that the simulation settles to the formula's steady state (see `physics.test.ts`). Work expected values out with code.
- Write `derivation.md` in the same expressions the code uses.

## 3. House style for the interactive parts

These are Kelvin's choices from the reference note. Keep them in the next note unless he says otherwise.

- **The equation is the control.** Pressing a term opens a popover with a slider and a number field. Derived quantities (ω₀, γ) are pressable too and change one primitive with the rest held. Sliders are never shown permanently.
- **Colour means term, everywhere.** Mass yellow, spring purple, damping green, drive orange, as `--t-*` variables with light and dark values. The equation, the switches, the curves and the animation share them. A new term gets a new colour.
- **Terms switch on and off.** Anything that depends on an off term dims: the plots drop to 40% opacity without a drive, quantity cards to 35%. Without a mass the equation is first order, so the mass stays on.
- **Hover shows a quantity on the plots.** A width is a vertical line at each end with a horizontal arrow between them. A position (ω₀, Ω) is one labelled line. Draw in the foreground colour, so it is white in dark mode.
- **Dragging across a plot sets the drive frequency.**
- **The animation reads like a free-body diagram.** A force arrow labelled F sits on a dashed vertical line through the ball, and its head scales with its length. Damping shows as a carpet on the floor. The spring is gray, anchored at x = 0, with a fixed coil count so it stretches. The ruler zooms out without an upper limit, because a capped ruler pinned the ball at the edge at resonance.
- **Plots show the physical lag, 0° to 180°.** Curves for the simpler configurations stay faintly behind the current one for comparison. An infinite response is drawn as an arrow.

## 4. The derivation

Kelvin edits `derivation.md` in nvim. The page reads it with `fs` and `src/lib/notes/render-markdown.ts` renders it at build time, so a dev server needs a browser reload after a save.

- **Syntax.** `###` headings, paragraphs, `- ` lists, `**bold**`, `*italic*`, `$…$` inline and `$$…$$` display maths, `\$` for a dollar sign. TeX that KaTeX cannot parse fails the build. Add features to the renderer with a test, and keep it small.
- **Start from the equation on the page**, in the same symbols.
- **Write out every algebra step a reader needs**, and leave out what the plots already show.
- **Define before use.** Say "Q is, by definition", and say "express the response as a complex number".
- **Words over abbreviations.** Write "right-hand side".
- **Point at the animation for intuition.** "Watch the ball against the force arrow" replaces a second derivation.
- **Stop when the point is made.**
- **Change Kelvin's words only when he asks.** When he asks for a check, report suggestions and apply them once he agrees.

## 5. Wiring

1. `src/app/notes/<slug>/page.tsx` reads the Markdown and renders the note. Styles go in `src/app/notes/<slug>/<slug>.css`.
2. Add a link under Notes in `src/components/navigation.ts`, with a one-line description. The `/notes` grid lists it by itself.
3. Add a 24 × 24 outline pictogram in `src/components/tool-pictograms.tsx`, with a comment saying what it draws.

## 6. Verify

Done when every check passes and you have looked at the screenshots.

1. Run `npx tsc --noEmit`, `npm run lint` and `npm test`.
2. Build in a copy. `npm run build` overwrites `.next` and breaks a `next dev` running on the same tree, and Kelvin usually has one on :3000. Tar the repo without `node_modules`, `.next` and `.git`, then `cp -a node_modules` into the copy (a symlinked `node_modules` fails under Turbopack), run `next build` there, and delete the copy. Check that `out/notes/<slug>/index.html` contains the derivation.
3. Screenshot with Playwright at 1360 and 390 px wide, in light and dark (`document.documentElement.setAttribute("data-mode", "dark")`). Cover every combination of term switches and every hover. Count `.katex-error` in the derivation (it must be 0). Leave the animation running at resonance for 10 seconds and check the ball keeps moving.
4. The headless Chromium here lacks system libraries and apt has empty lists. Run `apt-get -o Dir::State::lists=/tmp/chromelibs/lists -o Dir::Cache=/tmp/chromelibs/cache -o Debug::NoLocking=1 update`, then `download` `libnspr4 libnss3 libatk1.0-0 libdbus-1-3 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libxkbcommon0 libasound2 libatspi2.0-0 libxi6`. Unpack each `.deb` with `dpkg -x` into `/tmp/chromelibs/root`, and set `LD_LIBRARY_PATH=/tmp/chromelibs/root/usr/lib/aarch64-linux-gnu:/tmp/chromelibs/root/lib/aarch64-linux-gnu`.
