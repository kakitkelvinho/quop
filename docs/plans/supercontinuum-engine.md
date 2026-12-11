# Plan: supercontinuum physics in quop-engine

Move the supercontinuum physics into quop-engine as pure, tested modules, released as `v0.3.0`. QUOP then imports them and keeps only the UI. This file is the hand-off for the engine work: the maths, the API, the tests, and what to port.

The reference implementation is on QUOP's branch `claude/laughing-bohr-1920cl` (draft PR kakitkelvinho/quop#461), in `src/components/builder/supercontinuum/`: `fft.ts`, `glass.ts`, `fiber.ts`, `gnlse.ts`, `regime.ts`. Rewrite it in the engine's JavaScript and JSDoc style (§2), keeping its maths and behaviour. Do not redesign it. Its numbers were checked against the lab's write-up (the "Supercontinuum generation" tab and its Appendix C).

## 1. Scope

| quop-engine (this plan) | QUOP (later PR) |
|---|---|
| `fft.js`: radix-2 FFT | Web Worker and its hook |
| `glass.js`: refractive index, GDD and TOD of materials | Page, fields, glass table, scan |
| `fibre.js`: dispersion model, SCG-800 preset | Spectrum chart, map along the fibre |
| `gnlse.js`: propagation, band power, density | Glass presets (coupling kit) |
| `pulse.js` (extended): regime estimates | Spectrometer CSV parsing |
| Generated type declarations (`types/`) | Measured laser spectra, as dated CSVs in `public/data/` |

## 2. Conventions

Follow the engine's existing style (`src/tmm.js`, `src/pulse.js`):

- JavaScript with `// @ts-check` and JSDoc types. No TypeScript files.
- Units in names: `lambda_nm`, `gdd_fs2`, `tod_fs3`, `length_m`, `power_W`, `gamma_perWkm`.
- Pure functions at the boundary: inputs are not mutated, results are new data. Scratch buffers inside `simulate` are fine.
- Time dependence $e^{-i\omega t}$, as `tmm.js` already states.
- Export each module as a namespace from `src/index.js`: `fft`, `glass`, `fibre`, `gnlse`.
- Spell `fibre` in names and prose (British, as QUOP does); the product name `SCG-800` stays as is.
- Types come from the JSDoc. The engine generates `.d.ts` files from it and ships them (§9), so consumers never write the engine's types by hand.
- The engine holds physics, not lab measurements. A measured spectrum is an input to `simulate()`; the data file lives with whoever measured it (§10).
- Tests in `test/*.test.js`, run with `node --test`. The engine has no dev dependencies today. Use seeded random arrays for the FFT law, or add `fast-check` as a dev dependency (QUOP already uses it).

Internal units in `gnlse.js`: time in fs, angular frequency in rad/fs, length in m, power in W, envelope $A$ in $\sqrt{\mathrm{W}}$. Then $c = 299.792458$ nm/fs.

## 3. FFT (`fft.js`)

`planFft(n)` returns `{ size, forward(re, im), inverse(re, im) }`. It works in place on split `Float64Array`s, and `n` is a power of two.

$$
X_k = \sum_{n=0}^{N-1} x_n\, e^{-2\pi i k n/N} \quad\text{(forward)}, \qquad
x_n = \frac{1}{N}\sum_{k=0}^{N-1} X_k\, e^{+2\pi i k n/N} \quad\text{(inverse)}.
$$

Plan the bit-reversal table and twiddles once per size: a run makes tens of thousands of transforms.

## 4. Glass (`glass.js`)

### Refractive index

Two forms, with $\lambda$ in µm:

$$
\text{Sellmeier:}\quad n^2(\lambda) - 1 = \sum_{i=1}^{3} \frac{B_i\,\lambda^2}{\lambda^2 - C_i}
\qquad
\text{Ghosh:}\quad n^2(\lambda) = A + \frac{B\,\lambda^2}{\lambda^2 - C} + \frac{D\,\lambda^2}{\lambda^2 - E}
$$

| Material | Form | Coefficients | Source |
|---|---|---|---|
| N-BK7 | Sellmeier | B = 1.03961212, 0.231792344, 1.01046945; C = 0.00600069867, 0.0200179144, 103.560653 | Schott |
| Fused silica | Sellmeier | B = 0.6961663, 0.4079426, 0.8974794; C = 0.0684043², 0.1162414², 9.896161² | Malitson 1965 |
| N-SF1 | Sellmeier | B = 1.60865158, 0.237725916, 1.51530653; C = 0.0119654879, 0.0590589722, 135.521676 | Schott |
| N-SF10 | Sellmeier | B = 1.62153902, 0.256287842, 1.64447552; C = 0.0122241457, 0.0595736775, 147.468793 | Schott |
| MgF₂, ordinary | Sellmeier | B = 0.48755108, 0.39875031, 2.3120353; C = 0.04338408², 0.09461442², 23.793604² | Dodge 1984 |
| Crystal quartz, ordinary | Ghosh | A = 1.28604141, B = 1.07044083, C = 1.00585997e-2, D = 1.10202242, E = 100 | Ghosh 1999 |
| Calcite, extraordinary | Ghosh | A = 1.35859695, B = 0.8242783, C = 1.06689543e-2, D = 0.14429128, E = 120 | Ghosh 1999 |

D-ZLAF52LA (coupling asphere) has no fit in the reference. It stores it as fixed values at 795 nm: 122 fs²/mm and 76 fs³/mm. In the engine, give it a published Sellmeier fit (refractiveindex.info lists one; decided in §10), and cite the source in `GLASSES`. Check the fit against those values: within 3% for GDD and 5% for TOD, as in test 4. If it misses, stop and report it rather than tune the coefficients. The setup has no Faraday isolator, so TGG, its rotator crystal, is not in the table.

### GDD and TOD

For a path $L$ of material, with $\lambda$ and $L$ in m:

$$
\mathrm{GDD} = \frac{\lambda^3 L}{2\pi c^2}\,\frac{d^2 n}{d\lambda^2},
\qquad
\mathrm{TOD} = -\frac{\lambda^4 L}{4\pi^2 c^3}\left(3\,\frac{d^2 n}{d\lambda^2} + \lambda\,\frac{d^3 n}{d\lambda^3}\right).
$$

Take the derivatives by five-point finite differences in µm with $h = 0.004$ µm:

$$
n'' \approx \frac{-n_{-2} + 16 n_{-1} - 30 n_0 + 16 n_{+1} - n_{+2}}{12 h^2},
\qquad
n''' \approx \frac{n_{+2} - 2 n_{+1} + 2 n_{-1} - n_{-2}}{2 h^3}.
$$

Then convert: $n''$ in µm⁻² × 10¹² gives m⁻², and $n'''$ in µm⁻³ × 10¹⁸ gives m⁻³. GDD in s² × 10³⁰ gives fs², and TOD in s³ × 10⁴⁵ gives fs³.

API:

- `GLASSES`: the frozen table above, each `{ id, label, source, terms }`
- `refractiveIndex(material, lambda_um)`
- `dispersionPerMm(material, lambda_nm)` returns `{ gdd_fs2, tod_fs3 }`
- `totalDispersion(elements, lambda_nm)`: a sum over `{ material, thickness_mm }` or typed `{ gdd_fs2, tod_fs3 }` elements

## 5. Fibre (`fibre.js`)

### Dispersion model

The dispersion parameter is a cubic in $\lambda$ through the two zero-dispersion wavelengths (ZDWs), scaled to a known value at a reference wavelength:

$$
D(\lambda) = a\,(\lambda - \lambda_1)(\lambda - \lambda_2)\,\big(1 + b\,(\lambda - \lambda_r)\big),
\qquad
a = \frac{D_r}{(\lambda_r - \lambda_1)(\lambda_r - \lambda_2)}.
$$

Here $\lambda$ is in nm and $D$ in ps/(nm·km), which is 10⁻⁶ s/m². Clip $\lambda$ to 450–2,000 nm before evaluating: beyond that the cubic is unsupported extrapolation.

$$
\beta_2(\lambda) = -\frac{\lambda^2 D(\lambda)}{2\pi c},
\qquad
\beta_3 = \frac{d\beta_2}{d\omega} = -\frac{\lambda^2}{2\pi c}\,\frac{d\beta_2}{d\lambda}.
$$

### SCG-800 preset

| Parameter | Value | Basis |
|---|---|---|
| `length_m` | 0.12 | data sheet |
| `gamma_perWkm` | 95 | data sheet, at 780 nm |
| $\lambda_1$, $\lambda_2$ | 754 nm, 1,260 nm | data-sheet curve |
| $\lambda_r$, $D_r$ | 795 nm, 25.3 ps/(nm·km) | data-sheet curve |
| $b$ | −8.8 × 10⁻⁴ nm⁻¹ | chosen so that $\beta_3(795) = +68{,}000$ fs³/m, the value of the write-up's fit |

This gives $\beta_2(795) = -8{,}489$ fs²/m, against −8,500 in the write-up's fit.

The write-up fitted a fourth-order polynomial to 932 digitized data-sheet points. The cubic stands in for that data. Let the engine also take a tabulated $D(\lambda)$, interpolated linearly, so the digitized curve can replace the cubic (a follow-up, §10). Let it also take Taylor coefficients $\beta_2, \beta_3, \dots$ at $\omega_0$: the textbook soliton test (§8) needs a constant $\beta_2$.

## 6. Pulse and regime (`pulse.js`, extended)

Reuse the existing `GAUSSIAN_TBP`, `transformLimit_fs` and `stretched_fs`. Add:

$$
E = \frac{P_\text{coupled}}{f_\text{rep}},
\qquad
T_\text{TL} = \frac{0.441\,\lambda_0^2}{c\,\Delta\lambda},
\qquad
T = T_\text{TL}\sqrt{1 + \left(\frac{4\ln 2\;\mathrm{GDD}}{T_\text{TL}^2}\right)^2},
\qquad
P_0 = 0.939\,\frac{E}{T}\ \text{(Gaussian)}.
$$

$$
\mathrm{GDD}_\text{fibre} = -\beta_2 L \ \text{(what the fibre's dispersion undoes alone)},
\qquad
\mathrm{GDD}_\text{out} = \mathrm{GDD} + \beta_2 L,
\qquad
\phi_{NL} = \gamma P_0 L.
$$

The soliton numbers are for the pulse once compressed to its transform limit, taken as sech². There $T_0 = T_\text{TL}/1.763$ and $P_c = 0.881\,E/T_\text{TL}$:

$$
L_D = \frac{T_0^2}{|\beta_2|},
\qquad
L_{NL} = \frac{1}{\gamma P_c},
\qquad
N = \sqrt{\frac{L_D}{L_{NL}}},
\qquad
L_\text{fiss} \approx \frac{L_D}{N},
\qquad
L_\text{MI} \approx 16\,L_{NL}.
$$

Below $N \approx 16$ fission comes before modulation instability, and the continuum stays coherent (Dudley, Genty and Coen 2006, Sec. VI.D). For the regime chart's boundary, the energy that gives soliton order $N$ at length $T$ is

$$
E_N = \frac{1.763^2\,|\beta_2|}{0.88\,\gamma\,T}\,N^2.
$$

API: `regime({ lambda0_nm, fwhm_nm, gdd_fs2, power_W, repRate_Hz, fibre })` returns the numbers above, with units in their names.

## 7. Propagation (`gnlse.js`)

### Equation

The generalized nonlinear Schrödinger equation in the frequency domain, in a frame moving at the pump's group velocity (Dudley, Genty and Coen, Rev. Mod. Phys. 78, 1135, 2006, Eq. 2):

$$
\frac{\partial \tilde A}{\partial z}
= \underbrace{\Big[\, i\big(\beta(\omega) - \beta_0 - \beta_1\Omega\big) - \tfrac{\alpha(\omega)}{2} \Big]}_{\hat L(\omega)} \tilde A
\;+\; \underbrace{i\gamma\,\frac{\omega}{\omega_0}\, \mathcal F\Big\{ A(z,T) \int_{-\infty}^{\infty} R(T')\,|A(z, T - T')|^2\, dT' \Big\}}_{\hat N(\tilde A)},
\qquad \Omega = \omega - \omega_0.
$$

The field is $\sum \tilde A(\Omega)\, e^{i(\beta(\omega) z - \omega t)}$. Ordinary glass therefore adds the phase $+\tfrac{1}{2}\mathrm{GDD}\,\Omega^2$, opposite in sign to the fibre's $\beta_2 L$.

### Grid

$N$ points (default 8,192; 4,096 is enough for tests) with $\Delta t = 1000/1024$ fs. The frequency window is then 1,024 THz, reaching down to 337 nm with a 795 nm centre.

$$
t_n = n\,\Delta t, \qquad
\Omega_k = \frac{2\pi}{N\Delta t} \times \begin{cases} k, & k < N/2 \\ k - N, & k \ge N/2 \end{cases},
\qquad \omega_k = \omega_0 + \Omega_k,\quad \lambda_k = \frac{2\pi c}{\omega_k}.
$$

The time grid wraps: the pulse sits at $n = 0$, and the circular transforms handle the wrap.

Transforms: $A = \text{forward}(\tilde A)$ and $\tilde A = \text{inverse}(A)$. With $t_n = n\Delta t$ this is exactly $A(t) = \sum_k \tilde A_k\, e^{-i\Omega_k t}$.

### Linear operator

$\beta(\omega) - \beta_0 - \beta_1\Omega$ is $\beta_2$ integrated twice from $\omega_0$:

$$
D_k = \int_{\omega_0}^{\omega_k}\!\!\int_{\omega_0}^{\omega'} \beta_2(\omega'')\, d\omega''\, d\omega'.
$$

Evaluate $\beta_2$ at each $\lambda_k$ (clipped, so $\omega \le 0$ maps to 2,000 nm). Sort by $\Omega$ and integrate outward from $\Omega = 0$ in both directions with the trapezoid rule, twice. $D_k$ is in m⁻¹ when $\beta_2$ is in fs²/m and $\Omega$ in rad/fs.

Loss: $\alpha_k = 200$ m⁻¹ where $\lambda_k < 470$ nm, $\lambda_k > 1{,}900$ nm or $\omega_k \le 0$, and 0 elsewhere. This absorbs light before it wraps round the periodic frequency grid: $e^{-24}$ over 12 cm. Make the edges parameters with these defaults, since they suit a ~800 nm pump only.

$$
\hat L_k = i D_k - \frac{\alpha_k}{2},
\qquad
e^{\hat L_k h/2} = e^{-\alpha_k h/4}\,\big(\cos(D_k h/2) + i \sin(D_k h/2)\big).
$$

### Raman response

$$
R(T) = (1 - f_R)\,\delta(T) + f_R\, h_R(T),
\qquad
h_R(T) = \frac{\tau_1^2 + \tau_2^2}{\tau_1 \tau_2^2}\, e^{-T/\tau_2} \sin(T/\tau_1)\;\Theta(T),
$$

with $f_R = 0.18$, $\tau_1 = 12.2$ fs and $\tau_2 = 32$ fs (Blow and Wood 1989). Discretise it causally on the wrapped grid as $h_n = h_R(n\Delta t)$ for $0 \le n < N/2$ and 0 otherwise. Normalise so that $\sum_n h_n = 1$; the prefactor then drops out. Precompute $H = \text{forward}(h)$. The convolution is

$$
(h \circledast I)_n = \text{inverse}\big(H \cdot \text{forward}(I)\big)_n, \qquad I_n = |A_n|^2.
$$

### Nonlinear operator

For a step $h$, with $s_k = \omega_k/\omega_0$ (or 1 with self-steepening off):

1. $A = \text{forward}(\tilde A)$ and $I = |A|^2$.
2. $J = (1 - f_R)\, I + f_R\,(h \circledast I)$, or $J = I$ with Raman off.
3. $\tilde P = \text{inverse}(A \cdot J)$.
4. $h\,\hat N_k = i\, h\, \gamma\, s_k\, \tilde P_k$, so the real part is $-h\gamma s_k \operatorname{Im}\tilde P_k$ and the imaginary part is $h\gamma s_k \operatorname{Re}\tilde P_k$.

That is four FFTs per evaluation and sixteen per step.

### RK4IP step (Hult 2007)

$$
\begin{aligned}
\tilde A_I &= e^{\hat L h/2}\,\tilde A(z) \\
k_1 &= e^{\hat L h/2}\; h\hat N\big(\tilde A(z)\big) \\
k_2 &= h\hat N\big(\tilde A_I + k_1/2\big) \\
k_3 &= h\hat N\big(\tilde A_I + k_2/2\big) \\
k_4 &= h\hat N\big(e^{\hat L h/2}(\tilde A_I + k_3)\big) \\
\tilde A(z + h) &= e^{\hat L h/2}\Big(\tilde A_I + \tfrac{k_1}{6} + \tfrac{k_2}{3} + \tfrac{k_3}{3}\Big) + \tfrac{k_4}{6}
\end{aligned}
$$

### Step size (Heidt 2009)

The equation conserves photon number, Raman and self-steepening included, so its change over a step measures the local error:

$$
N_\text{ph} = \sum_{\omega_k > 0} \frac{|\tilde A_k|^2}{\omega_k},
\qquad
\Delta N_\text{abs} = \sum_{\omega_k > 0} \frac{|\tilde A_k|^2\,(1 - e^{-\alpha_k h})}{\omega_k},
\qquad
\delta = \left|\frac{N_\text{ph}(z + h) - N_\text{ph}(z) + \Delta N_\text{abs}}{N_\text{ph}(z)}\right|.
$$

With tolerance $\tau$ (default 10⁻⁶):

- if $\delta > 2\tau$, reject the step and retry at $h/2$;
- if $\delta < \tau/2$, accept it and make the next step $2^{0.2}h$;
- otherwise accept it and keep $h$.

Start at $h = 10$ µm and cap it at $L/200$. Shorten the step that would pass a snapshot position, so snapshots land exactly on it.

### Input field

Spectral intensity per unit angular frequency, any scale:

- Gaussian: $S_k = \exp\!\big(-4\ln 2\,(\omega_k - \omega_0)^2/\Delta\omega^2\big)$, with $\Delta\omega = 2\pi c\,\Delta\lambda/\lambda_0^2$.
- Measured: interpolate the per-wavelength data linearly at $\lambda_k$, clamp it at 0, and multiply by $\lambda_k^2$. That factor is the Jacobian from per-wavelength to per-frequency. Outside the data, $S_k = 0$.

Then apply the glass phase and scale to the pulse energy:

$$
\tilde A_k = \sqrt{S_k}\; \exp\!\Big[i\Big(\tfrac{1}{2}\mathrm{GDD}\,\Omega_k^2 + \tfrac{1}{6}\mathrm{TOD}\,\Omega_k^3\Big)\Big],
\qquad
\text{scaled so that}\quad N\Delta t \sum_k |\tilde A_k|^2 = E = \frac{P_\text{coupled}}{f_\text{rep}}.
$$

That follows from Parseval with this normalisation: $\Delta t \sum_n |A_n|^2 = N \Delta t \sum_k |\tilde A_k|^2$. Use $\Delta t$ in s here, so $E$ is in J.

### Outputs

Keep the bins with $350 \le \lambda_k \le 2{,}400$ nm, sorted by wavelength. Per bin:

$$
P_k = f_\text{rep}\, N\Delta t\, |\tilde A_k|^2 \ \ [\mathrm W],
\qquad
\Delta\lambda_k = \frac{\lambda_k^2}{c\, N \Delta t} \ \ [\mathrm{nm}],
\qquad
S_k = \frac{1000\,P_k}{\Delta\lambda_k} \ \ [\mathrm{mW/nm}].
$$

- `bandPower_W(spectrum, from_nm, to_nm)`: $\sum P_k$ over bins with $\lambda_k \in [\lambda_1, \lambda_2)$. No smoothing.
- `density_mWnm(spectrum, smoothFwhm_nm)`: $S_k$, optionally convolved with a Gaussian of that FWHM, weighted by $\Delta\lambda$, so the integral is kept.
- The input pulse's FWHM and peak power, from $|A(0, t)|^2$ with linear interpolation at the half-maximum crossings.
- Snapshots: bin powers at `snapshots` evenly spaced $z$, input and output included.
- `steps`, `rejectedSteps`, and `absorbedFraction` $= \sum \Delta N_\text{abs} / N_\text{ph}(0)$.

`simulate(input, onProgress?)` with `input = { lambda0_nm, spectrum, gdd_fs2, tod_fs3, power_W, repRate_Hz, fibre, points, tolerance, raman, selfSteepening, snapshots }`. `onProgress(fraction)` is a callback, so QUOP's worker can report progress. It is not a side effect on the inputs.

Performance target: 8,192 points over 12 cm in ~3 s in Node 22, about 500 steps. The reference meets it.

## 8. Tests

Each test names its source. "Write-up" means the lab's supercontinuum write-up (Appendix C).

| # | Test | Expected |
|---|---|---|
| 1 | FFT: inverse(forward(x)) = x for random x, N = 64 | within 10⁻⁹ |
| 2 | FFT against the direct DFT sum, N = 16 | within 10⁻⁹ |
| 3 | $n$ at 795 nm for the 7 fitted materials | write-up table, within 0.1% |
| 4 | GDD and TOD per mm at 795 nm: BK7 45/32, N-SF1 150/98, N-SF10 158/103, fused silica 37/27, MgF₂ 20/14, quartz 43/31, calcite 41/21, D-ZLAF52LA 122/76 | GDD within 3%, TOD within 5% |
| 5 | 10 mm of N-BK7 | ≈ 450 fs², within 2% |
| 6 | Coupling kit: 2 × (1.5 mm quartz + 1.5 mm MgF₂), 10 mm N-SF1, 1.9 mm D-ZLAF52LA | 1,850–1,990 fs², 1,210–1,300 fs³ |
| 7 | SCG-800: $D = 0$ at both ZDWs; $\beta_2(795)$, $\beta_3(795)$; $\beta_2 < 0$ at 1,000 nm, $> 0$ at 700 nm | −8,500 and +68,000, within 1% |
| 8 | Regime at 20 mW, 55 nm, 1,920 fs² | $E$ = 0.25 nJ, $T_\text{TL}$ = 16.9 fs, $T$ = 300–330 fs, $-\beta_2 L$ = 1,000–1,050 fs², $N$ = 3–5 |
| 9 | $\gamma = 0$: every output bin equals its input bin | within 10⁻⁹ of the total |
| 10 | Fibre of 1 µm, GDD only (1,000 fs²): input FWHM | $T$ of §6, within 2% |
| 11 | Fundamental soliton: constant $\beta_2$, $N = 1$, Raman and steepening off, $z = 5 L_D$ | shape kept, peak within 1% |
| 12 | Photon number at the output, with absorption counted | within 10³ τ of the input |
| 13 | Coupling kit (GDD 1,848, TOD = 0.7 × GDD), 20 mW, 55 nm Gaussian, 4,096 points | 881–930 nm in 5–7 mW (write-up: 5.8–6.3 mW, measured spectrum) |
| 14 | 6,000 fs² of glass at 20 mW | 881–930 nm < 0.5 mW |
| 15 | Convergence for case 13: 8,192 vs 16,384 points, τ = 10⁻⁶ vs 10⁻⁷ | band powers within 1% |
| 16 | Smoothed density keeps the integral | within 1% |
| 17 | Write-up's check: 100 fs transform-limited pump, 25 mW | 881–930 nm ≈ 3.3 mW; run it and record the value, not yet confirmed |
| 18 | Measured input: a made-up spectrum shaped like the 55 nm Gaussian, passed as arrays | same input FWHM as the Gaussian run, within 1% |
| 19 | Measured input with shoulders: a fixture built in the test from three Gaussians, not lab data | runs; 930–980 nm lower than for the plain Gaussian (case 13) |

Test 11 is new: it needs the Taylor-coefficient dispersion of §5. Tests 13–15 take a few seconds each. No test reads a lab measurement, so a new measurement never changes an engine test.

## 9. Release and QUOP follow-up

### Engine

1. **Generated types.** Add `typescript` as a dev dependency and a `types` script: `tsc -p tsconfig.types.json`. That config sets `allowJs`, `declaration`, `emitDeclarationOnly` and `outDir: "types"`, and includes `src/`. Commit `types/`: QUOP installs the engine from a git tag, so nothing builds on install. Point `package.json` at it, `"types": "./types/index.d.ts"`, also under `exports["."]`, and add `types` to `files`.
2. **Type check in CI.** Run `tsc --noEmit` over `src/` with `checkJs`, so a JSDoc error fails. Regenerate `types/` and fail if `git diff --exit-code types/` shows a change, so the committed types can't fall behind the code.
3. **`pulse.VITARA`.** Correct it to the write-up's values: `fwhm_nm: 55` (the measured 54–56 nm) and `power_W: 0.320`. Update its comment and any test that relied on the old values.
4. Engine PR with §3–§8 and the steps above, then tag `v0.3.0`. Update the README's module list.

### QUOP

1. Bump `quop-engine` to `#v0.3.0`. **Delete `src/quop-engine.d.ts`**: the engine's own types replace it. Fix whatever type errors appear: each one is a place where the hand-written file had drifted from the engine.
2. Replace `fft.ts`, `glass.ts`, `fiber.ts`, `gnlse.ts` and `regime.ts` with engine imports. Keep the worker, the UI, the presets and the CSV parser. Move the physics tests to the engine. Keep one QUOP test, that the page's default run reports a Stokes band power.
3. **Measured spectrum.** Save the write-up's digitized Vitara spectrum as a dated CSV, `public/data/vitara-spectrum-2026-11.csv` (wavelength in nm, intensity). The page opens with it as its input. Pasting a CSV still overrides it. The page names the file it is using. A new measurement is a new dated file, and the default changes in one line.

## 10. Decisions and follow-ups

Decided:

- **Measured spectra live in QUOP, not the engine.** The engine takes a spectrum as arrays. Each measurement is a dated CSV in QUOP's `public/data/`, as other real lab data already is. Re-measuring adds a file and touches no engine code or test.
- **The engine ships its own types** (§9). QUOP's hand-written `quop-engine.d.ts` goes, because TypeScript trusted it without checking it against the engine, so a rename in the engine would compile in QUOP and fail at runtime.
- **`pulse.VITARA` follows the write-up** (55 nm, 0.320 W) for now. It is also a dated measurement, so a later change may move it to QUOP on the same reasoning; nothing in QUOP uses it today.
- **D-ZLAF52LA gets a Sellmeier fit** from published data (§4), so every glass works at any wavelength.
- **No Faraday isolator.** The setup has none and none is planned, unless the fibre's back-reflection upsets the laser's mode locking. So there is no isolator-arm preset and no TGG.

- **SCG-800 dispersion stays the cubic of §5** for `v0.3.0`, with tabulated $D(\lambda)$ supported alongside it. The bench calibration (§11) absorbs its error together with the larger uncertainties in $\gamma$ and chirp, so a better curve is a follow-up, not a blocker.

Follow-ups, not part of `v0.3.0`:

- Digitize the SCG-800 data sheet's dispersion plot and make it the preset through the tabulated $D(\lambda)$; test 7 then checks the curve itself. The coupling kit's guide gives the first zero-dispersion wavelength as 760 nm; the cubic uses 754 nm, read off the data-sheet curve. The digitized curve settles it.
- Validate against the coupling kit guide's Figure 2.1: a pump under 8 fs at 800 nm, 85 MHz, 150 mW before the fibre and 75 mW after. Compare the spectral span and peak positions in dB, not absolute power, since the plot is normalised. It reaches 1,600 nm, so it checks the cubic far from the pump. Waiting on its raw data.

## 11. Later: calibration against the bench

Not part of `v0.3.0`. Built once the fibre is coupled and the first spectra are measured. The model is a grey box: physics gives the shape, and measurements fix the two inputs least known before the bench.

| Parameter | Why it is uncertain | Range to fit |
|---|---|---|
| Coupling efficiency $\eta$, so $P_\text{coupled} = \eta\,P_\text{before}$ | measured power after the fibre includes cladding light and output losses | 0.3–0.9 |
| Laser's own chirp, $\mathrm{GDD}_\text{laser}$ (with $\mathrm{TOD} = 0.75\,\mathrm{GDD}$, fused silica) | not measured | −500 to +1,000 fs² |

**Data.** A bench map: band powers (and the full spectrum, as a CSV) at a few settings, e.g. 5 powers × 5 added glass thicknesses. Each row records $P_\text{before}$, the added glass, the band powers, and the Vitara's power and spectrum at that time. It lives in QUOP as a dated CSV, like the laser spectrum.

**Fit.** Minimise over $\theta = (\eta, \mathrm{GDD}_\text{laser})$:

$$
\chi^2(\theta) = \sum_{\text{settings } s}\ \sum_{\text{bands } b} \left( \ln P^\text{meas}_{s,b} - \ln P^\text{model}_{s,b}(\theta) \right)^2 ,
$$

on logarithms, because band powers span decades and a relative error is what matters. The model is not smooth in $\theta$: in the glass scan, band power swings several-fold over a few hundred fs². So start with a grid, about 10 × 10 points (100 runs, minutes in the worker), then refine around the best cell. Gradient methods would stall.

**Engine API:** `calibrate({ base, settings, measured, grid })` returns the best $\theta$, the $\chi^2$ surface for plotting, and per-band residuals. Each run reuses `simulate()`; `calibrate` holds no new physics.

**Report:** the fitted $\eta$ and $\mathrm{GDD}_\text{laser}$, with the range over which $\chi^2$ stays within 1 of its minimum as their uncertainty. Show measured against model band powers for every setting. A residual pattern left after the fit, such as consistently too much light past 930 nm, points at the next suspect: $\gamma$, or the dispersion curve.

**Use at the bench:** for running the experiment, the measured map is the reference. The calibrated model interpolates between its settings and explains its trends.
