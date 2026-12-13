import { FormulaSheet } from "@/components/calculators/formula-sheet";
import { FrequencyPeriodCalculator } from "@/components/calculators/frequency-period-calculator";
import { toolMetadata } from "@/components/tool-intro";

export const metadata = toolMetadata("/calculators/frequency-period");

export default function FrequencyPeriodCalculatorPage() {
  return (
    <FrequencyPeriodCalculator>
      <FormulaSheet href="/calculators/frequency-period" />
    </FrequencyPeriodCalculator>
  );
}
