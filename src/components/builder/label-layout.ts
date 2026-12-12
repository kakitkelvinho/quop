export type LabelStyle = "space" | "station" | "blueprint";
export type LabelPoint = { x: number; y: number };
export type LabelRect = LabelPoint & { width: number; height: number };
export type LabelSegment = { from: LabelPoint; to: LabelPoint };
export type LabelFoot = { xMm: number; zMm: number; radiusMm: number };
export type RingPoint = { xMm: number; zMm: number; clearanceMm: number; ringMm: number };
export type CirclePoint = LabelPoint & { clearanceMm: number; ringMm: number };
export type LabelAnchor = {
  id: string;
  foot: LabelPoint;
  width: number;
  height: number;
  arrowPx: number;
  style?: LabelStyle;
  candidates: CirclePoint[];
  manual?: LabelPoint;
  obstacles: LabelRect[];
  priority: boolean;
};
export type LabelPlacement = LabelRect & {
  id: string;
  corner: "left" | "right";
  tip: LabelPoint;
  clearanceMm: number;
  path: string;
  markerPath?: string;
  arrowPath?: string;
};
/** Rings beyond the foot's outer radius, nearest first: a label moves out only when the nearer rings are more crowded. */
export const LABEL_RINGS_MM = [20, 45, 80, 120] as const;
export const LABEL_FOOT_CLEARANCE_MM = LABEL_RINGS_MM[0];
// Exact neighbour directions supplement the coarse circle without a dense search every drag frame.
const CIRCLE_SAMPLES = 32;
// Collision weights per px² covered. A plate drawn over hardware still reads, so hardware counts least; a Beam
// under a name hides where the light goes; two names on each other can't be read; a Panel must stay usable.
// The steps are wide, so on a crowded bench a label would rather lie on a part than on a Beam or another name.
const BEAM_CROSSING_WEIGHT = 4;
const LABEL_OVERLAP_WEIGHT = 10;
const RESERVED_OVERLAP_WEIGHT = 20;

/**
 * Each ring's candidates, with each point's nearest-neighbour clearance, so distant hardware cannot outweigh a close
 * neighbour. Only the nearest ring adds the exact directions away from each neighbour: the outer rings are a fallback
 * for crowded views, and the even samples keep their search, every drag frame, about the size of the nearest ring's.
 */
export function labelRings(foot: LabelFoot, neighbours: LabelFoot[], ringsMm: readonly number[] = LABEL_RINGS_MM): RingPoint[] {
  const even = Array.from({ length: CIRCLE_SAMPLES }, (_, index) => index * 2 * Math.PI / CIRCLE_SAMPLES);
  const away = [...even];
  for (const neighbour of neighbours) {
    if (neighbour.xMm !== foot.xMm || neighbour.zMm !== foot.zMm) {
      away.push(Math.atan2(foot.zMm - neighbour.zMm, foot.xMm - neighbour.xMm));
    }
  }
  const directions = (angles: number[]) => [...new Set(angles.map((angle) => (angle + 2 * Math.PI) % (2 * Math.PI)))]
    .sort((a, b) => a - b).map((angle) => ({ cos: Math.cos(angle), sin: Math.sin(angle) }));
  const nearest = directions(away), outer = directions(even);
  const innerMm = Math.min(...ringsMm);
  return ringsMm.flatMap((ringMm) => {
    const radiusMm = foot.radiusMm + ringMm;
    return (ringMm === innerMm ? nearest : outer).map(({ cos, sin }) => {
      const xMm = foot.xMm + cos * radiusMm;
      const zMm = foot.zMm + sin * radiusMm;
      let clearanceMm = neighbours.length ? Infinity : 0;
      for (const other of neighbours) {
        const dxMm = xMm - other.xMm, dzMm = zMm - other.zMm;
        clearanceMm = Math.min(clearanceMm, Math.sqrt(dxMm * dxMm + dzMm * dzMm) - other.radiusMm);
      }
      return { xMm, zMm, clearanceMm, ringMm };
    });
  }).sort(byRank);
}

// Already in this order, the per-frame sort in layoutLabels is a single pass.
const byRank = (a: { ringMm: number; clearanceMm: number }, b: { ringMm: number; clearanceMm: number }) =>
  a.ringMm - b.ringMm || b.clearanceMm - a.clearanceMm;

function overlap(a: LabelRect, b: LabelRect): number {
  return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
}

/** The length of a segment inside a rectangle (Liang–Barsky), so a diagonal Beam counts only where it crosses. */
export function segmentInRect(segment: LabelSegment, rect: LabelRect): number {
  const { from, to } = segment;
  const right = rect.x + rect.width, bottom = rect.y + rect.height;
  if (Math.max(from.x, to.x) < rect.x || Math.min(from.x, to.x) > right || Math.max(from.y, to.y) < rect.y || Math.min(from.y, to.y) > bottom) return 0;
  const dx = to.x - from.x, dy = to.y - from.y;
  let enter = 0, leave = 1;
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) enter = Math.max(enter, t); else leave = Math.min(leave, t);
    return enter <= leave;
  };
  if (!clip(-dx, from.x - rect.x) || !clip(dx, right - from.x) || !clip(-dy, from.y - rect.y) || !clip(dy, bottom - from.y)) return 0;
  return (leave - enter) * Math.hypot(dx, dy);
}

export function labelShape(width: number, height: number, corner: "left" | "right", toward: LabelPoint, arrowPx: number, style: LabelStyle = "space") {
  const cornerX = corner === "left" ? 0 : width;
  if (style === "station") {
    const inset = height * 0.15;
    const side = height - 2 * inset;
    const x = corner === "left" ? inset : width - inset - side;
    const centre = { x: x + side / 2, y: height / 2 };
    const dx = cornerX + toward.x - centre.x;
    const dy = toward.y - centre.y;
    const distance = Math.hypot(dx, dy) || 1;
    const ux = dx / distance, uy = dy / distance;
    const length = side * 0.28;
    const tip = { x: centre.x + ux * length, y: centre.y + uy * length };
    const tail = { x: centre.x - ux * length, y: centre.y - uy * length };
    const wing = length * 0.6;
    return {
      tip, path: `M0,0 H${width} V${height} H0 Z`,
      markerPath: `M${x},${inset} h${side} v${side} h${-side} Z`,
      arrowPath: `M${tail.x},${tail.y} L${tip.x},${tip.y} M${tip.x - ux * wing - uy * wing},${tip.y - uy * wing + ux * wing} L${tip.x},${tip.y} L${tip.x - ux * wing + uy * wing},${tip.y - uy * wing - ux * wing}`,
    };
  }
  if (style === "blueprint") {
    const dx = toward.x, dy = toward.y - height;
    const distance = Math.hypot(dx, dy);
    // Leave a small gap around the foot centre to keep the endpoint legible.
    const fraction = distance ? Math.max(0, 1 - 5 / distance) : 0;
    const tip = { x: cornerX + dx * fraction, y: height + dy * fraction };
    const otherX = corner === "left" ? width : 0;
    return { tip, path: `M${otherX},${height} H${cornerX} L${tip.x},${tip.y}` };
  }
  const distance = Math.hypot(toward.x, toward.y);
  const length = distance || 1;
  // At wide zoom, the pointer must stop before it crosses the foot.
  const arrowLength = Math.min(arrowPx, distance * 0.7);
  const tip = { x: cornerX + toward.x / length * arrowLength, y: toward.y / length * arrowLength };
  const base = Math.min(arrowLength * 0.65, width / 3, height / 3);
  const down = toward.y > 0;
  const points = corner === "left"
    ? [{ x: down ? 0 : base, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }, { x: 0, y: base }, tip]
    : [{ x: 0, y: 0 }, { x: down ? width : width - base, y: 0 }, tip, { x: width, y: base }, { x: width, y: height }, { x: 0, y: height }];
  return { tip, path: points.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`).join(" ") + " Z" };
}

function freeSpaceShape(width: number, height: number, foot: LabelPoint, arrowPx: number) {
  const basePoint = { x: Math.max(0, Math.min(width, foot.x)), y: Math.max(0, Math.min(height, foot.y)) };
  const dx = foot.x - basePoint.x, dy = foot.y - basePoint.y;
  const distance = Math.hypot(dx, dy);
  if (!distance) return { tip: basePoint, path: `M0,0 H${width} V${height} H0 Z` };
  const length = Math.min(arrowPx, distance * 0.7);
  const tip = { x: basePoint.x + dx / distance * length, y: basePoint.y + dy / distance * length };
  const perimeter = 2 * (width + height);
  const at = (position: number) => {
    const t = (position % perimeter + perimeter) % perimeter;
    if (t <= width) return { x: t, y: 0 };
    if (t <= width + height) return { x: width, y: t - width };
    if (t <= 2 * width + height) return { x: 2 * width + height - t, y: height };
    return { x: 0, y: perimeter - t };
  };
  const position = basePoint.y === 0 ? basePoint.x : basePoint.x === width ? width + basePoint.y :
    basePoint.y === height ? 2 * width + height - basePoint.x : perimeter - basePoint.y;
  const base = Math.min(length * 0.65, width / 3, height / 3);
  const start = position + base, end = position - base + perimeter;
  const corners = [0, width, width + height, 2 * width + height].flatMap((t) => [t, t + perimeter, t + 2 * perimeter])
    .filter((t) => t > start && t < end).sort((a, b) => a - b);
  const points = [at(start), ...corners.map(at), at(end), tip];
  return { tip, path: points.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`).join(" ") + " Z" };
}

function manualPlacement(anchor: LabelAnchor, viewport: { width: number; height: number }): LabelPlacement {
  const marginPx = 4 + anchor.arrowPx;
  const x = Math.max(marginPx, Math.min(viewport.width - anchor.width - marginPx, anchor.manual!.x));
  const y = Math.max(marginPx, Math.min(viewport.height - anchor.height - marginPx, anchor.manual!.y));
  const corner = anchor.foot.x < x + anchor.width / 2 ? "left" : "right";
  const cornerX = corner === "left" ? 0 : anchor.width;
  const shape = (anchor.style ?? "space") === "space"
    ? freeSpaceShape(anchor.width, anchor.height, { x: anchor.foot.x - x, y: anchor.foot.y - y }, anchor.arrowPx)
    : labelShape(anchor.width, anchor.height, corner, { x: anchor.foot.x - x - cornerX, y: anchor.foot.y - y }, anchor.arrowPx, anchor.style);
  const footX = anchor.foot.x - x, footY = anchor.foot.y - y;
  if (anchor.style === "blueprint" && footY < 0 && footX >= 0 && footX <= anchor.width) {
    // Route around the text when a manually moved underline sits below its Component.
    const gapPx = 5;
    const sideX = corner === "left" ? -gapPx : anchor.width + gapPx;
    const tip = { x: footX + (corner === "left" ? -gapPx : gapPx), y: footY };
    return { id: anchor.id, x, y, width: anchor.width, height: anchor.height, corner, clearanceMm: 0, tip,
      path: `M${anchor.width - cornerX},${anchor.height} H${cornerX} H${sideX} V${footY} H${tip.x}` };
  }
  return { id: anchor.id, x, y, width: anchor.width, height: anchor.height, corner, clearanceMm: 0, ...shape };
}

/**
 * Keep the corner on a ring around the foot. Candidates rank by collision, then ring (nearest first), then clearance,
 * so a label moves out only when a farther ring is less crowded. Beams count where they cross a label, between
 * hardware and labels in weight; a crossing costs its length times the label height, as if it hid that strip.
 */
export function layoutLabels(anchors: LabelAnchor[], viewport: { width: number; height: number }, reserved: LabelRect[] = [], beams: LabelSegment[] = []): LabelPlacement[] {
  const placed: LabelPlacement[] = [];
  const obstacles = [...new Map(anchors.flatMap((anchor) => anchor.obstacles).map((rect) => [JSON.stringify(rect), rect])).values()];
  const ordered = [...anchors].sort((a, b) => Number(!!b.manual) - Number(!!a.manual) || Number(b.priority) - Number(a.priority) || a.id.localeCompare(b.id));
  for (const anchor of ordered) {
    if (anchor.manual) { placed.push(manualPlacement(anchor, viewport)); continue; }
    let best: LabelPlacement | undefined;
    let leastCollision = Infinity;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const point of anchor.candidates) {
      minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
    }
    const envelope = {
      x: minX - anchor.width - anchor.arrowPx, y: minY - anchor.arrowPx,
      width: maxX - minX + 2 * (anchor.width + anchor.arrowPx), height: maxY - minY + anchor.height + 2 * anchor.arrowPx,
    };
    const nearby = obstacles.filter((obstacle) => overlap(envelope, obstacle) > 0);
    const nearbyReserved = reserved.filter((obstacle) => overlap(envelope, obstacle) > 0);
    const nearbyLabels = placed.filter((label) => overlap(envelope, label) > 0);
    const nearbyBeams = beams.filter((segment) => segmentInRect(segment, envelope) > 0);
    // Stops summing once a candidate is already no better than the best, which is where a crowded search spends its time.
    const collisionUpTo = (rect: LabelRect, limit: number) => {
      let collision = 0;
      for (const label of nearbyLabels) if ((collision += overlap(rect, label) * LABEL_OVERLAP_WEIGHT) >= limit) return collision;
      for (const obstacle of nearby) if ((collision += overlap(rect, obstacle)) >= limit) return collision;
      for (const obstacle of nearbyReserved) if ((collision += overlap(rect, obstacle) * RESERVED_OVERLAP_WEIGHT) >= limit) return collision;
      for (const segment of nearbyBeams) if ((collision += segmentInRect(segment, rect) * rect.height * BEAM_CROSSING_WEIGHT) >= limit) return collision;
      return collision;
    };
    // The first collision-free candidate is optimal once candidates are in rank order.
    for (const point of [...anchor.candidates].sort(byRank)) {
      const corner = point.x >= anchor.foot.x ? "left" : "right";
      const rect: LabelRect = {
        x: point.x - (corner === "right" ? anchor.width : 0), y: point.y,
        width: anchor.width, height: anchor.height,
      };
      if (rect.x < 4 || rect.x + rect.width > viewport.width - 4 || rect.y < 4 || rect.y + rect.height > viewport.height - 4) continue;
      const collision = collisionUpTo(rect, leastCollision);
      if (collision >= leastCollision) continue;
      const candidate: LabelPlacement = {
        ...rect, id: anchor.id, corner, clearanceMm: point.clearanceMm,
        ...labelShape(anchor.width, anchor.height, corner, { x: anchor.foot.x - point.x, y: anchor.foot.y - point.y }, anchor.arrowPx, anchor.style),
      };
      const cornerX = corner === "left" ? 0 : candidate.width;
      // A downward pointer along the rectangle edge would merge out of sight.
      if ((anchor.style ?? "space") === "space" && candidate.tip.y > 0 && Math.abs(candidate.tip.x - cornerX) < 1) continue;
      const left = Math.min(candidate.x, candidate.x + candidate.tip.x);
      const top = Math.min(candidate.y, candidate.y + candidate.tip.y);
      const right = Math.max(candidate.x + candidate.width, candidate.x + candidate.tip.x);
      const bottom = Math.max(candidate.y + candidate.height, candidate.y + candidate.tip.y);
      if (left < 4 || right > viewport.width - 4 || top < 4 || bottom > viewport.height - 4) continue;
      best = candidate;
      leastCollision = collision;
      if (collision === 0) break;
    }
    if (best) placed.push(best);
  }
  return placed;
}
