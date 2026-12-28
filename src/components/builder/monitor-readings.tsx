import type { BuilderHudProps } from "@/components/builder/builder-hud-props";
import { monitorHeadlines } from "@/components/builder/hud-lists";

/** more lines than this would hide the table they are read against */
const READINGS_SHOWN = 3;

/** What the Monitors read, over a phone's bar or at the foot of a tablet's table while a part is selected: selecting one shuts the Light sheet, just when moving it changes them. */
export function MonitorReadings({ components, trace }: Pick<BuilderHudProps, "components" | "trace">) {
  const readings = monitorHeadlines(components, trace);
  if (!readings.length) return null;
  const more = readings.length - READINGS_SHOWN;
  return (
    <ul className="monitorReadings" aria-label="Monitors">
      {readings.slice(0, READINGS_SHOWN).map(({ id, name, headline }) => (
        <li key={id}>
          <span className="monitorReadings__name">{name}</span>
          <span className="monitorReadings__value">{headline}</span>
        </li>
      ))}
      {more > 0 ? <li>{more} more in Light</li> : null}
    </ul>
  );
}
