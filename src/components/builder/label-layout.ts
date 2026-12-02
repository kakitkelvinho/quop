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
export type LabelPlacement = LabelRect & { id: string; lineX: number; lineY: number };

function overlap(a: LabelRect, b: LabelRect, gap = 4): number {
  return Math.max(0, Math.min(a.x + a.width + gap, b.x + b.width) - Math.max(a.x - gap, b.x)) *
    Math.max(0, Math.min(a.y + a.height + gap, b.y + b.height) - Math.max(a.y - gap, b.y));
}

/** Prefer short right-hand callouts; dense views trade distance for readable names. */
export function layoutLabels(anchors: LabelAnchor[], viewport: { width: number; height: number }, reserved: LabelRect[] = []): LabelPlacement[] {
  const placed: LabelPlacement[] = [];
  const obstacles = [...reserved, ...anchors.map((anchor) => anchor.obstacle)];
  const ordered = [...anchors].sort((a, b) => Number(b.priority) - Number(a.priority) || a.x - b.x || a.id.localeCompare(b.id));
  for (const anchor of ordered) {
    let best: LabelRect | undefined;
    let bestScore = Infinity;
    const gap = 10;
    const occupied = [...obstacles, ...placed];
    for (let row = 0; row <= 10; row++) {
      for (const vertical of row === 0 ? [0] : [row, -row]) {
        for (const side of [1, -1]) {
          const x = side === 1
            ? anchor.obstacle.x + anchor.obstacle.width + gap
            : anchor.obstacle.x - gap - anchor.width;
          const candidate = {
            x: Math.max(4, Math.min(viewport.width - anchor.width - 4, x)),
            y: Math.max(4, Math.min(viewport.height - anchor.height - 4, anchor.y - anchor.height / 2 + vertical * (anchor.height + 6))),
            width: anchor.width,
            height: anchor.height,
          };
          const collision = occupied.reduce((sum, obstacle) => sum + overlap(candidate, obstacle), 0);
          const distance = Math.hypot(candidate.x + candidate.width / 2 - anchor.x, candidate.y + candidate.height / 2 - anchor.y);
          const score = collision * 1000 + distance + Math.abs(candidate.x - x) * 2 + (side === -1 ? 12 : 0);
          if (score < bestScore) { best = candidate; bestScore = score; }
        }
      }
    }
    if (!best) continue;
    placed.push({
      ...best,
      id: anchor.id,
      lineX: Math.max(best.x, Math.min(best.x + best.width, anchor.x)),
      lineY: Math.max(best.y, Math.min(best.y + best.height, anchor.y)),
    });
  }
  return placed;
}
