/** The earlier view draws each Theme's own label; the default view draws a callout in every Theme. */
export type LabelStyle = "space" | "station" | "blueprint" | "callout";
export type LabelPoint = { x: number; y: number };
export type LabelRect = LabelPoint & { width: number; height: number };
export type LabelSegment = { from: LabelPoint; to: LabelPoint };
export type LabelFoot = { xMm: number; zMm: number; radiusMm: number };
export type RingPoint = { xMm: number; zMm: number; clearanceMm: number; ringMm: number };
export type CirclePoint = LabelPoint & { clearanceMm: number; ringMm: number };
/** Where a label sits: its near top corner from its foot, px. `outside` is a callout, whose line may leave any edge. */
export type LabelSpot = { xPx: number; yPx: number; corner: "left" | "right"; outside: boolean };
export type LabelAnchor = {
  id: string;
  foot: LabelPoint;
  width: number;
  height: number;
  arrowPx: number;
  style?: LabelStyle;
  candidates: CirclePoint[];
  manual?: LabelPoint;
  /** The spot the label has now, which it keeps unless another is clearly better. */
  held?: LabelSpot;
  obstacles: LabelRect[];
  priority: boolean;
};
export type LabelPlacement = LabelRect & {
  id: string;
  corner: "left" | "right";
  outside: boolean;
  tip: LabelPoint;
  clearanceMm: number;
  path: string;
  markerPath?: string;
  arrowPath?: string;
  /** All but Blueprint, whose underline already runs to the foot. */
  leaderPath?: string;
  /** The leader reaches well past the neighbouring parts, so it is drawn fainter. */
  longLeader: boolean;
};
/** Rings beyond the foot's outer radius, nearest first: a label moves out only when the nearer rings are more crowded. */
export const LABEL_RINGS_MM = [20, 45, 80] as const;
export const LABEL_FOOT_CLEARANCE_MM = LABEL_RINGS_MM[0];
// Exact neighbour directions supplement the coarse circle without a dense search.
const CIRCLE_SAMPLES = 32;
// The outer rings are a fallback before the spots outside the cluster, so half as many directions do.
const OUTER_CIRCLE_SAMPLES = 16;
// Collision weights per px² covered. A name over a part hides the part, and a plate or a line through the text
// leaves neither readable, so a part costs as much as another name; a Beam under a name only hides where the light
// goes; a Panel must stay usable. The steps are wide, so a label covers a part only when no free spot is left.
const BEAM_CROSSING_WEIGHT = 4;
const LABEL_OVERLAP_WEIGHT = 10;
const PART_OVERLAP_WEIGHT = LABEL_OVERLAP_WEIGHT;
const RESERVED_OVERLAP_WEIGHT = 20;
export const LABEL_WEIGHTS = { beam: BEAM_CROSSING_WEIGHT, label: LABEL_OVERLAP_WEIGHT, part: PART_OVERLAP_WEIGHT, panel: RESERVED_OVERLAP_WEIGHT } as const;
// A leader through a name strikes it out as a Beam under it would, and costs the same. Crossed leaders are only hard
// to follow, so they break ties between spots that cover equally.
const LEADER_CROSSING_WEIGHT = BEAM_CROSSING_WEIGHT;
// Callouts beyond the cluster, as on a technical drawing: the direction away from the cluster's centre first, then
// turned by these steps either side, so a label stays on its part's side and leaders rarely cross.
const OUTSIDE_TURNS_DEG = [0, 15, 30, 45, 70, 100];
const OUTSIDE_MARGIN_PX = 14;
const OUTSIDE_ROWS = 3;
// A label that jumps is harder to follow than one a little worse placed, so it leaves its spot only for one that covers
// this much less, or whose leader is this much shorter.
const HELD_COVER_RATIO = 1.25;
const HELD_LEADER_RATIO = 1.5;
const HELD_LEADER_SLACK_PX = 24;
const LONG_LEADER_PX = 70;

const isUnderlined = (style: LabelStyle) => style === "blueprint" || style === "callout";

/**
 * Each ring's candidates, with each point's nearest-neighbour clearance, so distant hardware cannot outweigh a close
 * neighbour. Only the nearest ring adds the exact directions away from each neighbour: the outer rings are a fallback
 * for crowded views, and their fewer even samples keep the search about the size of the nearest ring's.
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
  const nearest = directions(away), outer = directions(even.filter((_, index) => index % (CIRCLE_SAMPLES / OUTER_CIRCLE_SAMPLES) === 0));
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

// Already in this order, the sort in layoutLabels is a single pass.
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

/** Where Space's pointer or Blueprint's leader ends, relative to the label; Station's arrow stays inside its sign. */
function labelTip(width: number, height: number, corner: "left" | "right", toward: LabelPoint, arrowPx: number, style: Exclude<LabelStyle, "station">): LabelPoint {
  const cornerX = corner === "left" ? 0 : width;
  if (isUnderlined(style)) {
    const dx = toward.x, dy = toward.y - height;
    const distance = Math.hypot(dx, dy);
    // Leave a small gap around the foot centre to keep the endpoint legible.
    const fraction = distance ? Math.max(0, 1 - 5 / distance) : 0;
    return { x: cornerX + dx * fraction, y: height + dy * fraction };
  }
  const distance = Math.hypot(toward.x, toward.y);
  const length = distance || 1;
  // At wide zoom, the pointer must stop before it crosses the foot.
  const arrowLength = Math.min(arrowPx, distance * 0.7);
  return { x: cornerX + toward.x / length * arrowLength, y: toward.y / length * arrowLength };
}

export function labelShape(width: number, height: number, corner: "left" | "right", toward: LabelPoint, arrowPx: number, style: LabelStyle = "space") {
  const cornerX = corner === "left" ? 0 : width;
  if (style === "station") {
    // Sized as for one line, so a wrapped name's taller sign does not grow the square into the text beside it,
    // whose padding Station's stylesheet sizes from the font (arrowPx is 0.85 em).
    const side = Math.min(height * 0.7, 2 * arrowPx);
    const insetX = Math.min(height * 0.15, 0.4 * arrowPx);
    const top = (height - side) / 2;
    const x = corner === "left" ? insetX : width - insetX - side;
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
      markerPath: `M${x},${top} h${side} v${side} h${-side} Z`,
      arrowPath: `M${tail.x},${tail.y} L${tip.x},${tip.y} M${tip.x - ux * wing - uy * wing},${tip.y - uy * wing + ux * wing} L${tip.x},${tip.y} L${tip.x - ux * wing + uy * wing},${tip.y - uy * wing - ux * wing}`,
    };
  }
  const tip = labelTip(width, height, corner, toward, arrowPx, style);
  if (isUnderlined(style)) {
    const otherX = corner === "left" ? width : 0;
    // A callout's diagonal is its leader, a path of its own so that it can be fainter than the underline.
    if (style === "callout") return { tip, path: `M${otherX},${height} H${cornerX}` };
    return { tip, path: `M${otherX},${height} H${cornerX} L${tip.x},${tip.y}` };
  }
  const arrowLength = Math.hypot(tip.x - cornerX, tip.y);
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

/** Where a label's line to its foot starts, relative to the label: the underline's end, Space's pointer tip, or Station's plate edge. */
function leaderStart(style: LabelStyle, width: number, height: number, corner: "left" | "right", tip: LabelPoint, foot: LabelPoint): LabelPoint {
  if (isUnderlined(style)) return { x: corner === "left" ? 0 : width, y: height };
  if (style === "station") return { x: Math.max(0, Math.min(width, foot.x)), y: Math.max(0, Math.min(height, foot.y)) };
  return tip;
}

// Space's pointer and Station's sign only show the direction, so a label set back from its part needs a line in to it.
// A callout's diagonal is this line; Blueprint's underline runs on to the foot by itself.
function leaderPath(style: LabelStyle, start: LabelPoint, foot: LabelPoint): string | undefined {
  if (style === "blueprint") return undefined;
  const gapPx = 4;
  const dx = foot.x - start.x, dy = foot.y - start.y, distance = Math.hypot(dx, dy);
  if (distance <= 2 * gapPx) return undefined;
  return `M${start.x},${start.y} L${foot.x - dx / distance * gapPx},${foot.y - dy / distance * gapPx}`;
}

const isLong = (start: LabelPoint, foot: LabelPoint) => Math.hypot(foot.x - start.x, foot.y - start.y) > LONG_LEADER_PX;

type LabelShape = { tip: LabelPoint; path: string; markerPath?: string; arrowPath?: string };
// Every placement built with one key order, so the hot overlap tests see one object shape and stay fast.
function placement(id: string, x: number, y: number, width: number, height: number, corner: "left" | "right", outside: boolean, clearanceMm: number,
  shape: LabelShape, leaderPath?: string, longLeader = false): LabelPlacement {
  return { x, y, width, height, id, corner, outside, clearanceMm, tip: shape.tip, path: shape.path,
    markerPath: shape.markerPath, arrowPath: shape.arrowPath, leaderPath, longLeader };
}

/** Inside the viewport with room for a pointer, as a label beyond it could not be read or dragged back. */
function clampToViewport(anchor: LabelAnchor, point: LabelPoint, viewport: { width: number; height: number }): LabelPoint {
  const marginPx = 4 + anchor.arrowPx;
  return {
    x: Math.max(marginPx, Math.min(viewport.width - anchor.width - marginPx, point.x)),
    y: Math.max(marginPx, Math.min(viewport.height - anchor.height - marginPx, point.y)),
  };
}

/** A label whose top-left corner is set, not on a ring: dragged by hand, or a callout outside the cluster. */
function placeAt(anchor: LabelAnchor, x: number, y: number, dragged = false): LabelPlacement {
  const style = anchor.style ?? "space";
  const corner = anchor.foot.x < x + anchor.width / 2 ? "left" : "right";
  const cornerX = corner === "left" ? 0 : anchor.width;
  const footX = anchor.foot.x - x, footY = anchor.foot.y - y;
  // Beside its foot, a callout outside the cluster keeps the corner arrowhead it would have on a ring; a dragged one,
  // or one above or below its foot, points from the nearest edge, as a corner arrow would cut across the plate.
  const shape = style === "space" && (dragged || (footX >= 0 && footX <= anchor.width))
    ? freeSpaceShape(anchor.width, anchor.height, { x: footX, y: footY }, anchor.arrowPx)
    : labelShape(anchor.width, anchor.height, corner, { x: footX - cornerX, y: footY }, anchor.arrowPx, anchor.style);
  if (isUnderlined(style) && footY < 0 && footX >= 0 && footX <= anchor.width) {
    // Route around the text when a manually moved underline sits below its Component.
    const gapPx = 5;
    const sideX = corner === "left" ? -gapPx : anchor.width + gapPx;
    const tip = { x: footX + (corner === "left" ? -gapPx : gapPx), y: footY };
    const underline = `M${anchor.width - cornerX},${anchor.height} H${cornerX}`, around = `H${sideX} V${footY} H${tip.x}`;
    return style === "callout"
      ? placement(anchor.id, x, y, anchor.width, anchor.height, corner, true, 0, { tip, path: underline }, `M${cornerX},${anchor.height} ${around}`)
      : placement(anchor.id, x, y, anchor.width, anchor.height, corner, true, 0, { tip, path: `${underline} ${around}` });
  }
  const foot = { x: footX, y: footY };
  const start = leaderStart(style, anchor.width, anchor.height, corner, shape.tip, foot);
  return placement(anchor.id, x, y, anchor.width, anchor.height, corner, true, 0, shape, leaderPath(style, start, foot), isLong(start, foot));
}

/** A label whose near top corner is on a ring round its foot. */
function placeOnRing(anchor: LabelAnchor, x: number, y: number, corner: "left" | "right", clearanceMm: number): LabelPlacement {
  const style = anchor.style ?? "space";
  const foot = { x: anchor.foot.x - x, y: anchor.foot.y - y };
  const shape = labelShape(anchor.width, anchor.height, corner, { x: foot.x - (corner === "left" ? 0 : anchor.width), y: foot.y }, anchor.arrowPx, style);
  const start = leaderStart(style, anchor.width, anchor.height, corner, shape.tip, foot);
  return placement(anchor.id, x, y, anchor.width, anchor.height, corner, false, clearanceMm, shape, leaderPath(style, start, foot), isLong(start, foot));
}

/** A label the person dragged, kept where it can be read and dragged back. */
export function placeManual(anchor: LabelAnchor, manual: LabelPoint, viewport: { width: number; height: number }): LabelPlacement {
  const corner = clampToViewport(anchor, manual, viewport);
  return placeAt(anchor, corner.x, corner.y, true);
}

/** The label at a spot it already had, drawn at its present size. */
export function placeHeld(anchor: LabelAnchor, held: LabelSpot): LabelPlacement {
  const x = anchor.foot.x + held.xPx - (held.corner === "left" ? 0 : anchor.width), y = anchor.foot.y + held.yPx;
  return held.outside ? placeAt(anchor, x, y) : placeOnRing(anchor, x, y, held.corner, 0);
}

export function spotOf(placement: LabelPlacement, foot: LabelPoint): LabelSpot {
  const { x, y, width, corner, outside } = placement;
  return { xPx: x + (corner === "left" ? 0 : width) - foot.x, yPx: y - foot.y, corner, outside };
}

// An underline can only reach a foot above the name by framing the text on three sides, which reads as a box.
const framesItsText = (anchor: LabelAnchor, placement: LabelRect) => isUnderlined(anchor.style ?? "space") &&
  anchor.foot.y < placement.y && anchor.foot.x >= placement.x && anchor.foot.x <= placement.x + placement.width;

/** The leader a placed label draws, in screen px, for the layout to keep other names and leaders off it. */
export function placedLeader(anchor: LabelAnchor, placement: LabelPlacement): LabelSegment {
  const foot = { x: anchor.foot.x - placement.x, y: anchor.foot.y - placement.y };
  const start = leaderStart(anchor.style ?? "space", placement.width, placement.height, placement.corner, placement.tip, foot);
  return { from: { x: placement.x + start.x, y: placement.y + start.y }, to: anchor.foot };
}

function segmentsCross(a: LabelSegment, b: LabelSegment): boolean {
  const side = (p: LabelPoint, q: LabelPoint, r: LabelPoint) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return side(a.from, a.to, b.from) * side(a.from, a.to, b.to) < 0 && side(b.from, b.to, a.from) * side(b.from, b.to, a.to) < 0;
}

/**
 * Top-left corners of labels beyond the screen bounds of all the parts, along rays from the foot that point away
 * from the centre of the labelled feet, then turned either side: above the bounds for a ray going up, beside them
 * for a level one, and slid back into the viewport where the bench reaches its edge. Ring candidates often all land
 * on hardware on a crowded bench; this is where the free space is.
 */
export function outsideCandidates(anchor: LabelAnchor, bounds: LabelRect, centre: LabelPoint, viewport: { width: number; height: number }, beyondPx = 0): LabelPoint[] {
  const { foot } = anchor;
  const baseRad = foot.x === centre.x && foot.y === centre.y ? 0 : Math.atan2(foot.y - centre.y, foot.x - centre.x);
  const left = bounds.x - OUTSIDE_MARGIN_PX, right = bounds.x + bounds.width + OUTSIDE_MARGIN_PX;
  const top = bounds.y - OUTSIDE_MARGIN_PX, bottom = bounds.y + bounds.height + OUTSIDE_MARGIN_PX;
  const points: LabelPoint[] = [];
  for (const turnDeg of OUTSIDE_TURNS_DEG) {
    for (const sign of turnDeg ? [1, -1] : [1]) {
      const angle = baseRad + sign * turnDeg * Math.PI / 180;
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const exitPx = Math.max(0, Math.min(
        dx > 1e-9 ? (right - foot.x) / dx : dx < -1e-9 ? (left - foot.x) / dx : Infinity,
        dy > 1e-9 ? (bottom - foot.y) / dy : dy < -1e-9 ? (top - foot.y) / dy : Infinity,
      ));
      const x = foot.x + dx * (exitPx + beyondPx), y = foot.y + dy * (exitPx + beyondPx);
      points.push(clampToViewport(anchor, { x: dx >= 0 ? x : x - anchor.width, y: y - anchor.height * (1 - dy) / 2 }, viewport));
    }
  }
  return points;
}

/**
 * Labels are placed one at a time, so an early one can take the spot a later one's leader needed and the two cross.
 * Two labels whose leaders cross swap places, the edge nearer the cluster kept, when that covers no more and crosses
 * fewer leaders.
 */
function untangleLeaders(placed: LabelPlacement[], leaders: LabelSegment[], beyond: Set<string>, anchors: Map<string, LabelAnchor>,
  viewport: { width: number; height: number }, centre: LabelPoint, obstacles: LabelRect[], reserved: LabelRect[], beams: LabelSegment[]) {
  const cost = (index: number, rect: LabelPlacement, leader: LabelSegment, skip: number) => {
    let collision = 0, crossings = 0;
    for (const obstacle of obstacles) collision += overlap(rect, obstacle) * PART_OVERLAP_WEIGHT;
    for (const obstacle of reserved) collision += overlap(rect, obstacle) * RESERVED_OVERLAP_WEIGHT;
    for (const segment of beams) collision += segmentInRect(segment, rect) * rect.height * BEAM_CROSSING_WEIGHT;
    for (let other = 0; other < placed.length; other++) {
      if (other === index || other === skip) continue;
      collision += overlap(rect, placed[other]) * LABEL_OVERLAP_WEIGHT +
        (segmentInRect(leaders[other], rect) * rect.height + segmentInRect(leader, placed[other]) * placed[other].height) * LEADER_CROSSING_WEIGHT;
      if (segmentsCross(leader, leaders[other])) crossings += 1;
    }
    return { collision, crossings };
  };
  const moveTo = (anchor: LabelAnchor, slot: LabelPlacement) => {
    const nearEdgeLeft = slot.x + slot.width / 2 > centre.x;
    const corner = clampToViewport(anchor, { x: nearEdgeLeft ? slot.x : slot.x + slot.width - anchor.width, y: slot.y }, viewport);
    const rect = placeAt(anchor, corner.x, corner.y);
    return { rect, leader: placedLeader(anchor, rect) };
  };
  const of = placed.map((placement) => anchors.get(placement.id)!);
  // Ring leaders are short, so two that cross do so near their parts, where a swap would only move names apart.
  const movable = of.map((anchor) => !anchor.manual);
  const isBeyond = of.map((anchor) => beyond.has(anchor.id));
  for (let i = 0; i < placed.length; i++) {
    if (!movable[i]) continue;
    for (let j = i + 1; j < placed.length; j++) {
      if (!movable[j] || !(isBeyond[i] || isBeyond[j]) || !segmentsCross(leaders[i], leaders[j])) continue;
      const a = of[i], b = of[j];
      const movedA = moveTo(a, placed[j]), movedB = moveTo(b, placed[i]);
      if (overlap(movedA.rect, movedB.rect) > 0 || segmentsCross(movedA.leader, movedB.leader) ||
        framesItsText(a, movedA.rect) || framesItsText(b, movedB.rect)) continue;
      const afterA = cost(i, movedA.rect, movedA.leader, j), afterB = cost(j, movedB.rect, movedB.leader, i);
      const beforeA = cost(i, placed[i], leaders[i], j), beforeB = cost(j, placed[j], leaders[j], i);
      const pair = (segmentInRect(movedA.leader, movedB.rect) * b.height + segmentInRect(movedB.leader, movedA.rect) * a.height) * LEADER_CROSSING_WEIGHT;
      const pairBefore = (segmentInRect(leaders[i], placed[j]) * placed[j].height + segmentInRect(leaders[j], placed[i]) * placed[i].height) * LEADER_CROSSING_WEIGHT;
      if (afterA.collision + afterB.collision + pair > beforeA.collision + beforeB.collision + pairBefore) continue;
      // the pair's own crossing is gone, so as many crossings with the rest is still one fewer
      if (afterA.crossings + afterB.crossings > beforeA.crossings + beforeB.crossings) continue;
      placed[i] = movedA.rect; placed[j] = movedB.rect; leaders[i] = movedA.leader; leaders[j] = movedB.leader;
    }
  }
}

/**
 * Keep the corner on a ring around the foot or, failing that, beyond the cluster of parts. Candidates rank by
 * collision, then ring (nearest first), then clearance, then the spots outside the cluster, so a label moves out only
 * when a farther spot is less crowded. Parts and other names weigh the same, Beams less and Panels more; a Beam
 * crossing costs its length times the label height, as if it hid that strip. Among spots that cover equally, the one
 * whose leader crosses fewer leaders wins. A label that already has a spot (`held`) keeps it unless the new one is
 * clearly better, and those that keep a free spot are placed first, so one label moving does not push the rest around.
 */
export function layoutLabels(allAnchors: LabelAnchor[], viewport: { width: number; height: number }, reserved: LabelRect[] = [], beams: LabelSegment[] = []): LabelPlacement[] {
  // A part off the screen keeps its name hidden: clamped to the edge it would point at nothing in view, and zoomed in,
  // every such name would pile up along the edge over the names of the parts still shown.
  const anchors = allAnchors.filter(({ foot }) => foot.x >= 0 && foot.x <= viewport.width && foot.y >= 0 && foot.y <= viewport.height);
  const placed: LabelPlacement[] = [];
  const leaders: LabelSegment[] = [];
  const beyond = new Set<string>();
  const obstacles = [...new Map(anchors.flatMap((anchor) => anchor.obstacles).map((rect) => [JSON.stringify(rect), rect])).values()];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, sumX = 0, sumY = 0;
  for (const rect of [...obstacles, ...anchors.map((anchor) => ({ ...anchor.foot, width: 0, height: 0 }))]) {
    minX = Math.min(minX, rect.x); maxX = Math.max(maxX, rect.x + rect.width);
    minY = Math.min(minY, rect.y); maxY = Math.max(maxY, rect.y + rect.height);
  }
  for (const anchor of anchors) { sumX += anchor.foot.x; sumY += anchor.foot.y; }
  const bounds = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  const centre = { x: sumX / anchors.length, y: sumY / anchors.length };
  const ordered = [...anchors].sort((a, b) => Number(!!b.manual) - Number(!!a.manual) || Number(b.priority) - Number(a.priority) ||
    // by code point: localeCompare costs more than the rest of the sort
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const add = (anchor: LabelAnchor, label: LabelPlacement) => {
    placed.push(label);
    leaders.push(placedLeader(anchor, label));
    if (label.outside && !anchor.manual) beyond.add(anchor.id);
  };
  const covered = (label: LabelPlacement, leader: LabelSegment) => {
    let sum = 0;
    for (const obstacle of obstacles) sum += overlap(label, obstacle) * PART_OVERLAP_WEIGHT;
    for (const obstacle of reserved) sum += overlap(label, obstacle) * RESERVED_OVERLAP_WEIGHT;
    for (const segment of beams) sum += segmentInRect(segment, label) * label.height * BEAM_CROSSING_WEIGHT;
    for (const [index, other] of placed.entries()) {
      sum += overlap(label, other) * LABEL_OVERLAP_WEIGHT +
        (segmentInRect(leaders[index], label) * label.height + segmentInRect(leader, other) * other.height) * LEADER_CROSSING_WEIGHT;
    }
    return sum;
  };
  /** The held spot, if the label can still be read there and its line still leaves the near corner. */
  const heldPlacement = (anchor: LabelAnchor) => {
    if (!anchor.held) return undefined;
    const label = placeHeld(anchor, anchor.held);
    const reach = [label.x, label.x + label.width, label.x + label.tip.x], drop = [label.y, label.y + label.height, label.y + label.tip.y];
    const inView = Math.min(...reach) >= 4 && Math.max(...reach) <= viewport.width - 4 && Math.min(...drop) >= 4 && Math.max(...drop) <= viewport.height - 4;
    if (!inView) return undefined;
    if (label.outside) return framesItsText(anchor, label) ? undefined : label;
    return (label.corner === "left" ? anchor.held.xPx >= 0 : anchor.held.xPx <= 0) ? label : undefined;
  };
  const leaderLengthPx = ({ from, to }: LabelSegment) => Math.hypot(to.x - from.x, to.y - from.y);
  /** The spot to use of the two, and whether it is a held one that covers nothing. */
  const choose = (anchor: LabelAnchor, held: LabelPlacement | undefined, fresh: LabelPlacement | undefined) => {
    if (!held || !fresh) return { label: held ?? fresh, keepsFree: false };
    const heldLeader = placedLeader(anchor, held), freshLeader = placedLeader(anchor, fresh);
    const heldCover = covered(held, heldLeader), freshCover = covered(fresh, freshLeader);
    const near = leaderLengthPx(heldLeader) <= leaderLengthPx(freshLeader) * HELD_LEADER_RATIO + HELD_LEADER_SLACK_PX;
    const keep = heldCover < freshCover || (near && heldCover <= freshCover * HELD_COVER_RATIO);
    return { label: keep ? held : fresh, keepsFree: keep && heldCover === 0 };
  };
  const search = (anchor: LabelAnchor): LabelPlacement | undefined => {
    const style = anchor.style ?? "space";
    let best: LabelPlacement | undefined;
    let leastCollision = Infinity, leastLeaderCost = Infinity;
    // Rings first, each pass costing only what lies near its own candidates: the spots outside the cluster span
    // the whole bench, and a label needs them only when every ring spot covers something. A ring leader is short and
    // seldom crosses another, so the first free ring spot ends the search; outside, the long leaders are untangled.
    const searchAmong = (candidates: CirclePoint[], beyondCluster: boolean) => {
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const point of candidates) {
        left = Math.min(left, point.x); right = Math.max(right, point.x);
        top = Math.min(top, point.y); bottom = Math.max(bottom, point.y);
      }
      // The foot too, so every leader a candidate could cross or strike through lies within it.
      left = Math.min(left, anchor.foot.x); right = Math.max(right, anchor.foot.x);
      top = Math.min(top, anchor.foot.y); bottom = Math.max(bottom, anchor.foot.y);
      const envelope = {
        x: left - anchor.width - anchor.arrowPx, y: top - anchor.arrowPx,
        width: right - left + 2 * (anchor.width + anchor.arrowPx), height: bottom - top + anchor.height + 2 * anchor.arrowPx,
      };
      const nearby = obstacles.filter((obstacle) => overlap(envelope, obstacle) > 0);
      const nearbyReserved = reserved.filter((obstacle) => overlap(envelope, obstacle) > 0);
      const nearbyLabels = placed.filter((label) => overlap(envelope, label) > 0);
      const nearbyBeams = beams.filter((segment) => segmentInRect(segment, envelope) > 0);
      const nearbyLeaders = leaders.filter((segment) => segmentInRect(segment, envelope) > 0);
      // Stops summing once a candidate is already worse than the best, which is where a crowded search spends its time.
      const collisionAbove = (rect: LabelRect, limit: number) => {
        const left = rect.x, top = rect.y, right = rect.x + rect.width, bottom = rect.y + rect.height;
        let collision = 0;
        for (const label of nearbyLabels) {
          const width = Math.min(right, label.x + label.width) - Math.max(left, label.x);
          const height = Math.min(bottom, label.y + label.height) - Math.max(top, label.y);
          if (width > 0 && height > 0 && (collision += width * height * LABEL_OVERLAP_WEIGHT) > limit) return collision;
        }
        for (const obstacle of nearby) {
          const width = Math.min(right, obstacle.x + obstacle.width) - Math.max(left, obstacle.x);
          const height = Math.min(bottom, obstacle.y + obstacle.height) - Math.max(top, obstacle.y);
          if (width > 0 && height > 0 && (collision += width * height * PART_OVERLAP_WEIGHT) > limit) return collision;
        }
        for (const obstacle of nearbyReserved) if ((collision += overlap(rect, obstacle) * RESERVED_OVERLAP_WEIGHT) > limit) return collision;
        for (const segment of nearbyBeams) if ((collision += segmentInRect(segment, rect) * rect.height * BEAM_CROSSING_WEIGHT) > limit) return collision;
        for (const other of nearbyLeaders) if ((collision += segmentInRect(other, rect) * rect.height * LEADER_CROSSING_WEIGHT) > limit) return collision;
        return collision;
      };
      const crossings = (leader: LabelSegment) => {
        let count = 0;
        for (const other of nearbyLeaders) if (segmentsCross(leader, other)) count += 1;
        return count;
      };
      // Reused across candidates, as allocating these per candidate shows up in the frame time.
      const rect: LabelRect = { x: 0, y: 0, width: anchor.width, height: anchor.height };
      const leader: LabelSegment = { from: { x: 0, y: 0 }, to: anchor.foot };
      for (const point of candidates) {
        rect.x = point.x; rect.y = point.y;
        const corner = point.x >= anchor.foot.x ? "left" : "right";
        if (!beyondCluster) {
          if (corner === "right") rect.x -= anchor.width;
          if (rect.x < 4 || rect.x + rect.width > viewport.width - 4 || rect.y < 4 || rect.y + rect.height > viewport.height - 4) continue;
        }
        let collision = collisionAbove(rect, leastCollision);
        if (collision > leastCollision) continue;
        // Costed from the corner on a ring, or from the edge point nearest the foot outside the cluster, where the
        // pointer may leave any edge; outlines are built once the search ends, as building one for every better spot
        // is where a crowded search would spend its time.
        const cornerX = corner === "left" ? 0 : anchor.width;
        const cornerY = isUnderlined(style) ? anchor.height : style === "station" ? anchor.height / 2 : 0;
        if (beyondCluster && framesItsText(anchor, rect)) continue;
        leader.from.x = beyondCluster ? Math.max(rect.x, Math.min(rect.x + rect.width, anchor.foot.x)) : rect.x + cornerX;
        leader.from.y = beyondCluster ? Math.max(rect.y, Math.min(rect.y + rect.height, anchor.foot.y)) : rect.y + cornerY;
        for (const label of nearbyLabels) if ((collision += segmentInRect(leader, label) * label.height * LEADER_CROSSING_WEIGHT) > leastCollision) break;
        if (collision > leastCollision) continue;
        const cost = crossings(leader);
        if (collision === leastCollision && cost >= leastLeaderCost) continue;
        const foot = { x: anchor.foot.x - rect.x, y: anchor.foot.y - rect.y };
        if (!beyondCluster && style !== "station") {
          const tip = labelTip(anchor.width, anchor.height, corner, { x: foot.x - cornerX, y: foot.y }, anchor.arrowPx, style);
          // A downward pointer along the rectangle edge would merge out of sight.
          if (style === "space" && tip.y > 0 && Math.abs(tip.x - cornerX) < 1) continue;
          const reachLeft = Math.min(rect.x, rect.x + tip.x);
          const reachTop = Math.min(rect.y, rect.y + tip.y);
          const reachRight = Math.max(rect.x + rect.width, rect.x + tip.x);
          const reachBottom = Math.max(rect.y + rect.height, rect.y + tip.y);
          if (reachLeft < 4 || reachRight > viewport.width - 4 || reachTop < 4 || reachBottom > viewport.height - 4) continue;
        }
        best = placement(anchor.id, rect.x, rect.y, rect.width, rect.height, corner, beyondCluster, point.clearanceMm, { tip: foot, path: "" });
        leastCollision = collision;
        leastLeaderCost = cost;
        if (collision === 0 && (cost === 0 || !beyondCluster)) return true;
      }
      return false;
    };
    // Outside, the spots just beyond the bounds first, then a row further out each time those are taken.
    if (!searchAmong([...anchor.candidates].sort(byRank), false)) {
      for (let row = 0; row < OUTSIDE_ROWS && leastCollision > 0; row++) {
        if (searchAmong(outsideCandidates(anchor, bounds, centre, viewport, row * 1.5 * anchor.height)
          .map((point) => ({ ...point, clearanceMm: 0, ringMm: Infinity })), true)) break;
      }
    }
    if (!best) return undefined;
    return best.outside ? placeAt(anchor, best.x, best.y) : placeOnRing(anchor, best.x, best.y, best.corner, best.clearanceMm);
  };
  for (const anchor of ordered) if (anchor.manual) add(anchor, placeManual(anchor, anchor.manual, viewport));
  const automatic = ordered.filter((anchor) => !anchor.manual);
  const moving: LabelAnchor[] = [];
  for (const anchor of automatic) {
    const held = heldPlacement(anchor);
    const { label, keepsFree } = held ? choose(anchor, held, search(anchor)) : { label: undefined, keepsFree: false };
    if (label && keepsFree) add(anchor, label); else moving.push(anchor);
  }
  for (const anchor of moving) {
    const { label } = choose(anchor, heldPlacement(anchor), search(anchor));
    if (label) add(anchor, label);
  }
  untangleLeaders(placed, leaders, beyond, new Map(ordered.map((anchor) => [anchor.id, anchor])), viewport, centre, obstacles, reserved, beams);
  return placed;
}
