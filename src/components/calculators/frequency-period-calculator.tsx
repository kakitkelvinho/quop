"use client";

import { useState, type ReactNode } from "react";

import { LinkedFields } from "@/components/calculators/linked-fields";
import {
  changeUnit,
  FREQUENCY_UNITS,
  frequencyQuantity,
  editField,
  TIME_UNITS,
  periodQuantity,
  unitLabel,
  type FrequencyUnit,
  type LinkedPair,
  type TimeUnit,
} from "@/components/calculators/linked-pair";
import { ToolIntro } from "@/components/tool-intro";

const unitOptions = (units: Record<string, number>) =>
  Object.keys(units).map((unit) => ({ value: unit, label: unitLabel(unit) }));

const PERIOD_OPTIONS = unitOptions(TIME_UNITS);
const FREQUENCY_OPTIONS = unitOptions(FREQUENCY_UNITS);

export function FrequencyPeriodCalculator({ children }: { children?: ReactNode }) {
  const [pair, setPair] = useState<LinkedPair>(() => editField(0, "80"));
  const [periodUnit, setPeriodUnit] = useState<TimeUnit>("ns");
  const [frequencyUnit, setFrequencyUnit] = useState<FrequencyUnit>("MHz");

  return (
    <section className="pageSection">
      <ToolIntro href="/calculators/frequency-period" />

      <div className="calculatorSheet">
        <LinkedFields
          pair={pair}
          onEdit={(side, text) => setPair(editField(side, text))}
          fields={[
            {
              label: "Frequency",
              quantity: frequencyQuantity(frequencyUnit),
              unit: unitLabel(frequencyUnit),
              units: {
                value: frequencyUnit,
                options: FREQUENCY_OPTIONS,
                onChange: (value) => {
                  const next = value as FrequencyUnit;
                  setPair(changeUnit(pair, 0, frequencyQuantity(frequencyUnit), frequencyQuantity(next)));
                  setFrequencyUnit(next);
                },
              },
            },
            {
              label: "Period",
              quantity: periodQuantity(periodUnit),
              unit: unitLabel(periodUnit),
              units: {
                value: periodUnit,
                options: PERIOD_OPTIONS,
                onChange: (value) => {
                  const next = value as TimeUnit;
                  setPair(changeUnit(pair, 1, periodQuantity(periodUnit), periodQuantity(next)));
                  setPeriodUnit(next);
                },
              },
            },
          ]}
        />
      </div>

      {children}
    </section>
  );
}
