import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  changeUnit,
  distanceQuantity,
  editField,
  energyQuantity,
  frequencyQuantity,
  FREQUENCY_UNITS,
  linkedTexts,
  paceQuantity,
  periodQuantity,
  rayleighRangeQuantity,
  ramanShiftQuantity,
  scatteredWavelengthQuantity,
  readNumber,
  speedQuantity,
  timeQuantity,
  TIME_UNITS,
  waistQuantity,
  wavelengthQuantity,
  wavenumberFromEnergy,
  type LinkedQuantities,
  type FrequencyUnit,
  type TimeUnit,
} from "./linked-pair.ts";
import { parsePace } from "./pace.ts";

const photon: LinkedQuantities = [wavelengthQuantity, energyQuantity];
const pace: LinkedQuantities = [paceQuantity, speedQuantity];

describe("frequency and period", () => {
  const quantities: LinkedQuantities = [frequencyQuantity("MHz"), periodQuantity("ns")];

  it("converts 80 MHz to 12.5 ns and back", () => {
    // T = 1 / (80 × 10⁶ Hz) = 12.5 × 10⁻⁹ s.
    assert.deepEqual(linkedTexts(editField(0, "80"), quantities), ["80", "12.5000"]);
    assert.deepEqual(linkedTexts(editField(1, "12.5"), quantities), ["80.0000", "12.5"]);
  });

  it("converts with every frequency and period unit", () => {
    for (const unit of Object.keys(FREQUENCY_UNITS) as FrequencyUnit[]) {
      const text = String(80e6 / FREQUENCY_UNITS[unit]);
      assert.equal(linkedTexts(editField(0, text), [frequencyQuantity(unit), periodQuantity("ns")])[1], "12.5000");
    }
    for (const unit of Object.keys(TIME_UNITS) as TimeUnit[]) {
      const text = String(12.5e-9 / TIME_UNITS[unit]);
      assert.equal(linkedTexts(editField(1, text), [frequencyQuantity("MHz"), periodQuantity(unit)])[0], "80.0000");
    }
  });

  it("preserves the physical value when either source unit changes", () => {
    const frequency = changeUnit(editField(0, "80"), 0, frequencyQuantity("MHz"), frequencyQuantity("GHz"));
    assert.deepEqual(linkedTexts(frequency, [frequencyQuantity("GHz"), periodQuantity("ns")]), ["0.08", "12.5000"]);
    const period = changeUnit(editField(1, "12.5"), 1, periodQuantity("ns"), periodQuantity("ps"));
    assert.deepEqual(linkedTexts(period, [frequencyQuantity("MHz"), periodQuantity("ps")]), ["80.0000", "12500"]);
  });

  it("leaves the other field empty for invalid or non-positive values", () => {
    for (const text of ["", "abc", "0", "-80", "Infinity", "NaN", "1e309", "1e-320"]) {
      assert.deepEqual(linkedTexts(editField(0, text), quantities), [text, ""]);
      assert.deepEqual(linkedTexts(editField(1, text), quantities), ["", text]);
    }
    assert.equal(frequencyQuantity("THz").read("1e300"), null);
  });

  it("reads decimal commas and scientific notation", () => {
    assert.deepEqual(linkedTexts(editField(1, "12,5"), quantities), ["80.0000", "12,5"]);
    assert.deepEqual(linkedTexts(editField(0, "8 × 10¹"), quantities), ["8 × 10¹", "12.5000"]);
  });
});

describe("linkedTexts", () => {
  it("agrees with the tool index samples on first load", () => {
    assert.deepEqual(linkedTexts(editField(0, "550"), photon), ["550", "2.2543"]);
    assert.deepEqual(linkedTexts(editField(0, "30"), [timeQuantity("fs"), distanceQuantity("um")]), [
      "30",
      "8.99377",
    ]);
    assert.deepEqual(linkedTexts(editField(0, "4:30"), pace), ["4:30", "13.33"]);
  });

  it("works the other field out from whichever was typed in last", () => {
    assert.deepEqual(linkedTexts(editField(1, "1.2"), photon), ["1033.2", "1.2"]);
    assert.deepEqual(linkedTexts(editField(1, "12"), pace), ["5:00", "12"]);
  });

  it("keeps the source exactly as typed", () => {
    assert.deepEqual(linkedTexts(editField(0, "1,064"), photon), ["1,064", "1.1653"]);
    assert.deepEqual(linkedTexts(editField(0, " 550.000 "), photon)[0], " 550.000 ");
  });

  it("empties the other field when the source is empty or invalid", () => {
    assert.deepEqual(linkedTexts(editField(0, ""), photon), ["", ""]);
    assert.deepEqual(linkedTexts(editField(0, "abc"), photon), ["abc", ""]);
    assert.deepEqual(linkedTexts(editField(1, "0"), photon), ["", "0"]);
    assert.deepEqual(linkedTexts(editField(1, "-3"), pace), ["", "-3"]);
    assert.deepEqual(linkedTexts(editField(0, "4:75"), pace), ["4:75", ""]);
  });

  it("reads back a value the other field wrote in scientific form", () => {
    const [, written] = linkedTexts(editField(0, "1e-15"), [timeQuantity("s"), distanceQuantity("m")]);
    assert.equal(written, "2.99792 × 10⁻⁷");
    assert.equal(readNumber(written), 2.99792e-7);
  });
});

describe("changeUnit", () => {
  it("re-expresses the source in its new unit and keeps it the source", () => {
    const before = distanceQuantity("cm");
    const after = distanceQuantity("um");
    const pair = changeUnit(editField(1, "1"), 1, before, after);
    assert.deepEqual(pair, { source: 1, text: "10000" });
    assert.deepEqual(linkedTexts(pair, [timeQuantity("ps"), after]), ["33.3564", "10000"]);
  });

  it("leaves the source alone when the other field's unit changes", () => {
    const pair = editField(0, "30");
    assert.equal(changeUnit(pair, 1, distanceQuantity("um"), distanceQuantity("mm")), pair);
    assert.deepEqual(linkedTexts(pair, [timeQuantity("fs"), distanceQuantity("mm")]), ["30", "0.00899377"]);
  });

  it("keeps a source that doesn't read as a number as typed", () => {
    const pair = editField(0, "3..0");
    assert.equal(changeUnit(pair, 0, timeQuantity("fs"), timeQuantity("ps")), pair);
  });
});

describe("parsePace", () => {
  it("takes m:ss and decimal minutes", () => {
    assert.equal(parsePace("4:30"), parsePace("4.5"));
    assert.equal(parsePace("4,5"), parsePace("4.5"));
    assert.equal(parsePace("4:05"), 60 / (4 + 5 / 60));
  });

  it("refuses seconds past 59, a stray colon and a zero pace", () => {
    assert.equal(parsePace("4:60"), null);
    assert.equal(parsePace("4:"), null);
    assert.equal(parsePace("1:2:3"), null);
    assert.equal(parsePace("0:00"), null);
    assert.equal(parsePace(""), null);
  });
});

describe("Raman shift", () => {
  const excitation = wavenumberFromEnergy(wavelengthQuantity.read("532")!);
  const raman: LinkedQuantities = [ramanShiftQuantity(excitation), scatteredWavelengthQuantity];

  it("takes the excitation line's wavenumber as 1/λ in cm⁻¹", () => {
    assert.ok(Math.abs(excitation - 1e7 / 532) < 1e-9);
  });

  it("puts a Stokes shift at a longer wavelength and anti-Stokes at a shorter one", () => {
    // silicon's 520.7 cm⁻¹ line under a 532 nm laser
    assert.deepEqual(linkedTexts(editField(0, "520.7"), raman), ["520.7", "547.157"]);
    assert.deepEqual(linkedTexts(editField(0, "-520.7"), raman), ["-520.7", "517.660"]);
  });

  it("works the shift out from a scattered wavelength", () => {
    assert.deepEqual(linkedTexts(editField(1, "547.157"), raman), ["520.70", "547.157"]);
  });

  it("has no scattered light for a shift past the excitation, nor without one", () => {
    assert.deepEqual(linkedTexts(editField(0, "20000"), raman), ["20000", ""]);
    assert.deepEqual(linkedTexts(editField(0, "1000"), [ramanShiftQuantity(null), scatteredWavelengthQuantity]), [
      "1000",
      "",
    ]);
  });
});

describe("Gaussian beam", () => {
  const beam = (lambda: number | null): LinkedQuantities => [waistQuantity("um"), rayleighRangeQuantity("mm", lambda)];

  it("works the Rayleigh range out from the waist, z_R = πw₀²/λ", () => {
    // 100 µm at 1064 nm: π × (1e-4 m)² / 1.064e-6 m = 29.526 mm
    assert.deepEqual(linkedTexts(editField(0, "100"), beam(1064e-9)), ["100", "29.526"]);
  });

  it("works the waist back out from a Rayleigh range", () => {
    assert.deepEqual(linkedTexts(editField(1, "29.526"), beam(1064e-9)), ["100.000", "29.526"]);
  });

  it("shortens the Rayleigh range by M² for the same waist", () => {
    const real: LinkedQuantities = [waistQuantity("um"), rayleighRangeQuantity("mm", 1064e-9, 1.3)];
    // 29.526 mm / 1.3
    assert.deepEqual(linkedTexts(editField(0, "100"), real), ["100", "22.712"]);
  });

  it("lengthens the Rayleigh range by n inside a medium", () => {
    const inGlass: LinkedQuantities = [waistQuantity("um"), rayleighRangeQuantity("mm", 1064e-9, 1, 1.5)];
    // 29.526 mm × 1.5
    assert.deepEqual(linkedTexts(editField(0, "100"), inGlass), ["100", "44.289"]);
  });

  it("gives nothing without a wavelength, nor for a waist of zero", () => {
    assert.deepEqual(linkedTexts(editField(0, "100"), beam(null)), ["100", ""]);
    assert.deepEqual(linkedTexts(editField(1, "10"), beam(null)), ["", "10"]);
    assert.deepEqual(linkedTexts(editField(0, "0"), beam(1064e-9)), ["0", ""]);
  });
});
