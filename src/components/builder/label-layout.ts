export type LabelRect = { x: number; y: number; width: number; height: number };
export type LabelSide = "right" | "left";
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
  side: LabelSide;
  slot: "right" | "left" | "below";
  lineX: number;
  lineY: number;
};

function overlap(a: LabelRect, b: LabelRect, gap = 4): number {
  const area = Math.max(0, Math.min(a.x + a.width + gap, b.x + b.width) - Math.max(a.x - gap, b.x)) *
    Math.max(0, Math.min(a.y + a.height + gap, b.y + b.height) - Math.max(a.y - gap, b.y));
  return area / Math.max(1, a.width * a.height);
}

/** Small name overlaps cost less than scattering callouts across the view. */
export function layoutLabels(
  anchors: LabelAnchor[],
  viewport: { width: number; height: number },
  reserved: LabelRect[] = [],
  previousSides: ReadonlyMap<string, LabelSide> = new Map(),
): LabelPlacement[] {
  const placed: LabelPlacement[] = [];
  const priorityIds = new Set(anchors.filter((anchor) => anchor.priority).map((anchor) => anchor.id));
  const ordered = [...anchors].sort((a, b) => Number(b.priority) - Number(a.priority) || a.x - b.x || a.id.localeCompare(b.id));
  for (const anchor of ordered) {
    const previous = previousSides.get(anchor.id);
    const candidates: { side: LabelSide; slot: LabelPlacement["slot"] }[] = [
      { side: "right", slot: "right" },
      { side: "left", slot: "left" },
      { side: previous ?? "right", slot: "below" },
    ];
    let best: LabelPlacement | undefined;
    let bestScore = Infinity;
    for (const { side, slot } of candidates) {
      const x = side === "right" ? anchor.obstacle.x + anchor.obstacle.width + 10 : anchor.obstacle.x - 10 - anchor.width;
      const y = anchor.y - anchor.height / 2 + (slot === "below" ? anchor.height + 6 : 0);
      const candidate: LabelPlacement = {
        id: anchor.id, side, slot,
        x: Math.max(4, Math.min(viewport.width - anchor.width - 4, x)),
        y: Math.max(4, Math.min(viewport.height - anchor.height - 4, y)),
        width: anchor.width, height: anchor.height, lineX: 0, lineY: 0,
      };
      const panels = reserved.reduce((sum, obstacle) => sum + overlap(candidate, obstacle), 0);
      const hardware = anchors.reduce((sum, other) => sum + overlap(candidate, other.obstacle), 0);
      const names = placed.reduce((sum, other) => sum + overlap(candidate, other) * (priorityIds.has(other.id) ? 1000 : 12), 0);
      const score = panels * 1000 + hardware * (anchor.priority ? 1000 : 40) + names +
        (slot === "below" ? 8 : side === "left" ? 3 : 0) +
        (previous && previous !== side ? 6 : 0) + Math.abs(candidate.x - x);
      if (score < bestScore) { best = candidate; bestScore = score; }
    }
    if (!best) continue;
    best.lineX = best.side === "right" ? best.x : best.x + best.width;
    best.lineY = best.y + best.height / 2;
    placed.push(best);
  }
  return placed;
}
