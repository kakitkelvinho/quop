import { snapOntoLight } from "./monitor.ts";
import { traceScene } from "./trace-scene.ts";
import type { BuilderSceneData } from "./types.ts";

/**
 * Snaps every Monitor that `next` moved or added onto traced light near it.
 * A Monitor that stayed put keeps its place even when the light moves away.
 */
export function snapMovedMonitors(previous: BuilderSceneData, next: BuilderSceneData): BuilderSceneData {
  const before = new Map(previous.components.map((component) => [component.id, component.position]));
  const moved = next.components.filter((component) => {
    if (component.type !== "monitor") return false;
    const was = before.get(component.id);
    return !was || was[0] !== component.position[0] || was[2] !== component.position[2];
  });
  if (moved.length === 0) return next;
  const trace = traceScene(next);
  let changed = false;
  const components = next.components.map((component) => {
    if (!moved.includes(component)) return component;
    const snapped = snapOntoLight(trace, component.position[0], component.position[2]);
    if (!snapped) return component;
    changed = true;
    return { ...component, position: snapped.position };
  });
  return changed ? { ...next, components } : next;
}
