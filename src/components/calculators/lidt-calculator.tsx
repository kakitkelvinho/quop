"use client";

import { useId, useState, type Dispatch, type SetStateAction, type ReactNode } from "react";

import { damageMargin, describeMargin } from "@/components/calculators/damage-margin";
import { DecimalNote } from "@/components/calculators/decimal-note";
import { formatPrefixed, formatSignificant } from "@/components/calculators/format-quantity";
import { DISTANCE_UNITS, unitLabel, type DistanceUnit } from "@/components/calculators/linked-pair";
import { parseFlexibleDecimal, readFlexibleDecimal } from "@/components/calculators/parse-flexible-decimal";
import { Readout } from "@/components/calculators/readout";
import { ToolIntro } from "@/components/tool-intro";

type LaserState = {
  power: string;
  repetition: string;
  radius: string;
  lidt: string;
};

/** The beam radius's units, as on the Gaussian beam page. */
const RADIUS_UNITS = ["um", "mm", "cm"] as const satisfies readonly DistanceUnit[];
type RadiusUnit = (typeof RADIUS_UNITS)[number];

type LaserFieldProps = {
  field: string;
  property: keyof LaserState;
  unit: string;
  value: string;
  setLaser: Dispatch<SetStateAction<LaserState>>;
  /** a picker in place of the fixed unit */
  units?: { value: string; options: readonly string[]; onChange: (value: string) => void };
  placeholder?: string;
};

function LaserField({
  field,
  property,
  unit,
  value,
  setLaser,
  units,
  placeholder,
}: LaserFieldProps) {
  return (
    <label className="field">
      <span>{field}</span>
      <div className="field__control">
        <input
          type="text"
          inputMode="decimal"
          placeholder={placeholder}
          value={value}
          onChange={(event) => {
            setLaser((previous) => ({
              ...previous,
              [property]: event.target.value,
            }));
          }}
        />
        {units ? (
          <select
            className="linkedField__unit"
            aria-label={`${field} unit`}
            value={units.value}
            onChange={(event) => units.onChange(event.target.value)}
          >
            {units.options.map((option) => (
              <option key={option} value={option}>
                {unitLabel(option)}
              </option>
            ))}
          </select>
        ) : (
          <span>{unit}</span>
        )}
      </div>
      <DecimalNote reading={readFlexibleDecimal(value)} />
    </label>
  );
}

/** `children`: the working under the fields, typeset on the server. */
export function LidtCalculator({ children }: { children?: ReactNode }) {
  const id = useId();
  const [laser, setLaser] = useState<LaserState>({
    power: "1",
    repetition: "1000",
    radius: "0.1",
    lidt: "",
  });
  const [radiusUnit, setRadiusUnit] = useState<RadiusUnit>("cm");
  const power = parseFlexibleDecimal(laser.power);
  const repetition = parseFlexibleDecimal(laser.repetition);
  const radiusTyped = parseFlexibleDecimal(laser.radius);
  const lidt = parseFlexibleDecimal(laser.lidt);
  // fluence is in J/cm², so the radius is taken in cm
  const radius = radiusTyped === null ? null : (radiusTyped * DISTANCE_UNITS[radiusUnit]) / DISTANCE_UNITS.cm;

  const pulseEnergy =
    power !== null && power > 0 && repetition !== null && repetition > 0
      ? power / repetition
      : Number.NaN;
  // E/(πw²) with w the 1/e² radius: the convention LIDT specs use.
  const fluence =
    Number.isFinite(pulseEnergy) && radius !== null && radius > 0
      ? pulseEnergy / (Math.PI * radius ** 2)
      : Number.NaN;
  const peakFluence = 2 * fluence;
  const energy = formatPrefixed(pulseEnergy, "J");
  const margin = damageMargin(lidt, fluence);
  const marginText = margin === null ? null : describeMargin(margin);

  // keeping the beam the same size when its unit changes: 0.1 cm becomes 1 mm
  function changeRadiusUnit(next: RadiusUnit) {
    if (radiusTyped !== null && Number.isFinite(radiusTyped)) {
      const converted = (radiusTyped * DISTANCE_UNITS[radiusUnit]) / DISTANCE_UNITS[next];
      setLaser((previous) => ({ ...previous, radius: String(Number(converted.toPrecision(6))) }));
    }
    setRadiusUnit(next);
  }

  return (
    <section className="pageSection">
      <ToolIntro href="/calculators/lidt-calculator" aside="Laser-induced damage threshold" />

      <div className="calculatorSheet">
        <section className="fieldGroup" aria-labelledby={`${id}-beam`}>
          <h2 className="fieldGroup__title" id={`${id}-beam`}>Beam</h2>
          <LaserField
            field="Average power"
            property="power"
            unit="W"
            value={laser.power}
            setLaser={setLaser}
          />
          <LaserField
            field="Repetition rate"
            property="repetition"
            unit="Hz"
            value={laser.repetition}
            setLaser={setLaser}
          />
          <LaserField
            field="Beam radius (1/e²)"
            property="radius"
            unit={unitLabel(radiusUnit)}
            value={laser.radius}
            setLaser={setLaser}
            units={{ value: radiusUnit, options: RADIUS_UNITS, onChange: (value) => changeRadiusUnit(value as RadiusUnit) }}
          />
        </section>

        <section className="fieldGroup" aria-labelledby={`${id}-optic`}>
          <h2 className="fieldGroup__title" id={`${id}-optic`}>Optic</h2>
          <LaserField
            field="LIDT (optional)"
            property="lidt"
            unit="J/cm²"
            value={laser.lidt}
            setLaser={setLaser}
            placeholder="from the optic's datasheet"
          />
        </section>

        <div className="calculatorSheet__result">
          <div className="resultPair">
            <Readout
              primary
              label={
                <>
                  Pulse energy <span className="readout__formula">P/f</span>
                </>
              }
              value={Number.isFinite(pulseEnergy) ? energy.value : null}
              unit={energy.unit}
            />
            {marginText ? (
              <Readout
                primary
                label={
                  <>
                    Damage margin <span className="readout__formula">LIDT/F</span>
                  </>
                }
                value={marginText.factor}
                unit={marginText.side === "at" ? "at threshold" : `${marginText.side} threshold`}
              />
            ) : (
              <Readout
                primary
                label={
                  <>
                    Fluence <span className="readout__formula">F = E/(πw²)</span>
                  </>
                }
                value={Number.isFinite(fluence) ? formatSignificant(fluence, 3) : null}
                unit="J/cm²"
              />
            )}
          </div>
          <p className="readoutAside">
            {marginText ? (
              <>
                <span className="readoutAside__item">
                  Fluence <span className="readout__formula">F = E/(πw²)</span>{" "}
                  <span className="readoutAside__value">{formatSignificant(fluence, 3)} J/cm²</span>
                </span>
                <span aria-hidden="true"> · </span>
              </>
            ) : null}
            <span className="readoutAside__item">
              Peak fluence <span className="readout__formula">2E/(πw²)</span>{" "}
              <span className="readoutAside__value">
                {Number.isFinite(peakFluence) ? `${formatSignificant(peakFluence, 3)} J/cm²` : "—"}
              </span>
            </span>
          </p>
          {marginText ? (
            <p className="field__note">
              The margin compares the LIDT with the fluence F = E/(πw²), not the peak.
            </p>
          ) : null}
        </div>
      </div>

      {children}
    </section>
  );
}
