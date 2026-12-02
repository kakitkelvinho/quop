export type LabelRect = { x: number; y: number; width: number; height: number };
export type LabelAnchor = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  obstacle: LabelRect;
  priority: boolean;
};
export type LabelPlacement = LabelRect & {
  id: string;
  slot: "right" | "below";
  lineX: number;
  lineY: number;
};

function overlap(a: LabelRect, b: LabelRect, gap = 4): number {
  const area = Math.max(0, Math.min(a.x + a.width + gap, b.x + b.width) - Math.max(a.x - gap, b.x)) *
    Math.max(0, Math.min(a.y + a.height + gap, b.y + b.height) - Math.max(a.y - gap, b.y));
  return area / Math.max(1, a.width * a.height);
}

/** Fixed right-hand rows keep names close even when a group is crowded. */
export function layoutLabels(
  anchors: LabelAnchor[],
  viewport: { width: number; height: number },
  reserved: LabelRect[] = [],
): LabelPlacement[] {
  const placed: LabelPlacement[] = [];
  const priorityIds = new Set(anchors.filter((anchor) => anchor.priority).map((anchor) => anchor.id));
  const ordered = [...anchors].sort((a, b) => Number(b.priority) - Number(a.priority) || a.x - b.x || a.id.localeCompare(b.id));
  for (const anchor of ordered) {
    let best: LabelPlacement | undefined;
    let bestScore = Infinity;
    let baselineHardware = 0;
    for (const slot of ["right", "below"] as const) {
      const x = Math.max(4, anchor.obstacle.x + anchor.obstacle.width + 6);
      const y = anchor.y - anchor.height / 2 + (slot === "below" ? anchor.height + 6 : 0);
      const candidate: LabelPlacement = {
        id: anchor.id, slot,
        x,
        y: Math.max(4, Math.min(viewport.height - anchor.height - 4, y)),
        width: Math.min(anchor.width, Math.max(0, viewport.width - x - 4)), height: anchor.height, lineX: 0, lineY: 0,
      };
      const panels = reserved.reduce((sum, obstacle) => sum + overlap(candidate, obstacle), 0);
      const hardware = anchors.reduce((sum, other) => sum + overlap(candidate, other.obstacle), 0);
      if (slot === "right") baselineHardware = hardware;
      const names = placed.reduce((sum, other) => sum + overlap(candidate, other) * (priorityIds.has(other.id) ? 1000 : 12), 0);
      const score = panels * 1000 + hardware * (anchor.priority ? 1000 : 40) + names +
        (slot === "below" ? (baselineHardware > 0 && hardware <= baselineHardware ? -1 : 8) : 0);
      if (score < bestScore) { best = candidate; bestScore = score; }
    }
    if (!best) continue;
    best.lineX = best.x;
    best.lineY = best.y + best.height / 2;
    placed.push(best);
  }
  return placed;
}
