import { CatmullRomCurve3, Quaternion, Vector3 } from "three";

import { FIBER_STUBS, connectionJack, leavesFromStub } from "./connection-jacks.ts";
import { CONNECTION_KINDS, bodyCentre, componentRadius, type BuilderComponent, type Connection, type ConnectionKind } from "./types.ts";

class TableConnectionCurve extends CatmullRomCurve3 {
  private restMm: number;

  constructor(points: Vector3[], restMm: number) {
    super(points, false, "centripetal");
    this.restMm = restMm;
  }

  override getPoint(t: number, optionalTarget = new Vector3()): Vector3 {
    const point = super.getPoint(t, optionalTarget);
    // Clamping samples alone still lets their interpolating spline dip below the table.
    point.y = Math.max(point.y, this.restMm);
    return point;
  }
}

function routeDirection(from: BuilderComponent, to: BuilderComponent): Vector3 {
  const direction = new Vector3(...bodyCentre(to)).sub(new Vector3(...bodyCentre(from))).setY(0);
  if (direction.lengthSq() < 1e-9) {
    direction.set(1, 0, 0).applyQuaternion(new Quaternion(...from.orientation)).setY(0);
    if (direction.lengthSq() < 1e-9) direction.set(1, 0, 0);
  }
  return direction.normalize();
}

function routeOffsetWorld(from: BuilderComponent, to: BuilderComponent, [along, across]: NonNullable<Connection["routeOffsetMm"]>): Vector3 {
  const direction = routeDirection(from, to);
  return direction.clone().multiplyScalar(along).addScaledVector(new Vector3(-direction.z, 0, direction.x), across);
}

export function connectionRouteOffset(from: BuilderComponent, to: BuilderComponent, dxMm: number, dzMm: number): NonNullable<Connection["routeOffsetMm"]> {
  const direction = routeDirection(from, to);
  return [dxMm * direction.x + dzMm * direction.z, -dxMm * direction.z + dzMm * direction.x];
}

/**
 * One end of a connection, from where it leaves its part down to where it
 * lands on the table, world mm. At a part with its own stub (a collimator's
 * fibre, a photodiode's jack on the back of its head) it follows that stub,
 * curling to whichever side the other end is on, so it never leaves at a
 * sharp angle or doubles back. At a part with a connector for it (see
 * connectionJack: a camera's back, a modulator's SMA) it leaves straight out
 * of the connector, then droops to the table, so it plugs in. Anything else
 * comes out of the part's side facing the other end, droops and drops to the
 * table, the way a stub does; between two close parts the drop is squeezed so
 * the landings never pass each other.
 */
function endPoints(part: BuilderComponent, other: BuilderComponent, kind: ConnectionKind, rest: number): Vector3[] {
  // stubs and cables leave the body, which a part with a port is drawn behind
  const [x, height, z] = bodyCentre(part);
  const axis = part.position[1];
  const [qx, qy, qz, qw] = part.orientation;
  const orientation = new Quaternion(qx, qy, qz, qw);
  const [ox, oy, oz] = bodyCentre(other);
  // the other end, in the part's frame
  const toward = new Vector3(ox - x, oy - height, oz - z).applyQuaternion(orientation.clone().invert());
  const placed = (point: Vector3) => point.sub(new Vector3(0, axis, 0)).applyQuaternion(orientation).add(new Vector3(x, height, z));

  const stub = leavesFromStub(part.type, kind) ? FIBER_STUBS[part.type] : undefined;
  if (stub) {
    // the stub curls to the part's +z; mirror it when the other end is on its -z side
    const side = toward.z < -1e-6 ? -1 : 1;
    return stub(axis).map(([px, py, pz]) => placed(new Vector3(px, py, pz * side)));
  }

  const jack = connectionJack(part, kind, toward.z);
  if (jack) {
    const at = new Vector3(...jack.at);
    const out = new Vector3(...jack.out);
    const h = at.y;
    // a connector pointing up lifts the cable clear, then it bends over toward the other end
    const rising = out.y > 0.5;
    const ahead = rising ? toward.clone().setY(0) : out.clone();
    if (ahead.lengthSq() < 1e-9) ahead.set(1, 0, 0);
    ahead.normalize();
    const lead = rising ? [at.clone(), at.clone().addScaledVector(out, 6), at.clone().addScaledVector(out, 9).addScaledVector(ahead, 10)] : [at.clone()];
    const start = rising ? at.clone().addScaledVector(out, 6).addScaledVector(ahead, 20) : at.clone();
    const beyond = (distance: number, y: number) => start.clone().addScaledVector(ahead, distance).setY(y);
    const drop = rising ? [beyond(0, h + 4)] : [beyond(8, h - 2)];
    return [
      ...lead,
      ...drop,
      beyond(20, h * 0.6),
      beyond(30, h * 0.3),
      beyond(38, Math.min(h, rest + 3)),
      beyond(60, rest),
    ].map(placed);
  }

  const out = new Vector3(ox - x, 0, oz - z);
  const apart = out.length();
  if (apart < 1e-6) out.set(1, 0, 0);
  out.normalize();
  const reach = componentRadius(part) * 0.8;
  const squeeze = Math.min(1, (0.4 * apart) / (reach + 64));
  const along = (distance: number, y: number) => new Vector3(x, y, z).addScaledVector(out, distance * squeeze);
  return [
    along(0, height),
    along(reach, height - 3),
    along(reach + 16, height * 0.75),
    along(reach + 26, height * 0.4),
    along(reach + 36, Math.min(height, rest + 3)),
    along(reach + 64, rest),
  ];
}

/** The way an end's last stretch heads along the table, away from its part. */
function heading(points: Vector3[]): Vector3 {
  const direction = new Vector3().subVectors(points[points.length - 1], points[points.length - 2]).setY(0);
  return direction.lengthSq() < 1e-9 ? direction.set(1, 0, 0) : direction.normalize();
}

/**
 * The run along the table between the two landings: a Hermite curve that
 * leaves each landing the way its end was heading, so a cable that lands
 * facing away from the other part turns round in a wide bend instead of a
 * kink, bowed a little to one side so it lies loose rather than ruled.
 */
function automaticTableRun(landA: Vector3, headA: Vector3, landB: Vector3, headB: Vector3, rest: number): Vector3[] {
  const span = new Vector3().subVectors(landB, landA).setY(0);
  const distance = span.length();
  if (distance < 1) return [];
  // never tighter than a fibre's bend, however close the landings
  const pull = Math.min(Math.max(distance * 0.6, 120), 300);
  const side = new Vector3(-span.z, 0, span.x).divideScalar(Math.max(distance, 1));
  const bow = Math.min(distance * 0.06, 30);
  const steps = Math.max(8, Math.ceil(distance / 20) * 2);
  const points: Vector3[] = [];
  for (let step = 1; step < steps; step += 1) {
    const t = step / steps;
    const t2 = t * t;
    const t3 = t2 * t;
    points.push(
      new Vector3()
        .addScaledVector(landA, 2 * t3 - 3 * t2 + 1)
        .addScaledVector(headA, pull * (t3 - 2 * t2 + t))
        .addScaledVector(landB, -2 * t3 + 3 * t2)
        // B's heading points away from B; the run arrives against it
        .addScaledVector(headB, -pull * (t3 - t2))
        .addScaledVector(side, bow * Math.sin(Math.PI * t))
        .setY(rest),
    );
  }
  return points;
}

function automaticHandle(landA: Vector3, headA: Vector3, landB: Vector3, headB: Vector3, rest: number): Vector3 {
  const points = automaticTableRun(landA, headA, landB, headB, rest);
  return points.length ? points[(points.length - 1) / 2] : landA.clone().add(landB).multiplyScalar(0.5).setY(rest);
}

function roundedTableRun(corners: Vector3[]): Vector3[] {
  const points = [corners[0].clone()];
  const lineTo = (end: Vector3) => {
    const start = points[points.length - 1];
    const steps = Math.ceil(start.distanceTo(end) / 4);
    // Dense straight samples keep Catmull-Rom interpolation from bowing long runs.
    for (let step = 1; step <= steps; step += 1) points.push(start.clone().lerp(end, step / steps));
  };
  for (let index = 1; index < corners.length - 1; index += 1) {
    const corner = corners[index];
    const incoming = corner.clone().sub(corners[index - 1]);
    const outgoing = corners[index + 1].clone().sub(corner);
    const trimMm = Math.min(24, incoming.length() * 0.45, outgoing.length() * 0.45);
    incoming.normalize();
    outgoing.normalize();
    if (incoming.dot(outgoing) > 0.999999 || trimMm < 0.01) {
      lineTo(corner);
      continue;
    }
    const enter = corner.clone().addScaledVector(incoming, -trimMm);
    const leave = corner.clone().addScaledVector(outgoing, trimMm);
    lineTo(enter);
    const steps = Math.max(4, Math.ceil(trimMm / 2));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      points.push(enter.clone().multiplyScalar((1 - t) ** 2).addScaledVector(corner, 2 * (1 - t) * t).addScaledVector(leave, t * t));
    }
  }
  lineTo(corners[corners.length - 1]);
  return points;
}

function rectangularTableRun(landA: Vector3, headA: Vector3, landB: Vector3, headB: Vector3, middle: Vector3): Vector3[] {
  const leadA = landA.clone().addScaledVector(headA, 24);
  const leadB = landB.clone().addScaledVector(headB, 24);
  const alongX = Math.abs(landB.x - landA.x) >= Math.abs(landB.z - landA.z);
  const axis = alongX ? "x" : "z";
  const direction = landB[axis] < landA[axis] ? -1 : 1;
  // The handle stays on a straight run even when dragged beyond either endpoint.
  const bendA = direction * Math.min(direction * leadA[axis], direction * middle[axis] - 32);
  const bendB = direction * Math.max(direction * leadB[axis], direction * middle[axis] + 32);
  const first = leadA.clone();
  const second = middle.clone();
  const third = middle.clone();
  const fourth = leadB.clone();
  first[axis] = second[axis] = bendA;
  third[axis] = fourth[axis] = bendB;
  const corners = [landA, leadA, first, second, middle, third, fourth, leadB, landB]
    .filter((point, index, all) => index === 0 || point.distanceToSquared(all[index - 1]) > 1e-9);
  return roundedTableRun(corners).slice(1, -1);
}

/**
 * The route a fibre or cable takes: out of one part, down to the table, along
 * it, and up into the other. Where the spline would dip below the table it is
 * held on it, so the run between the parts rests on the table.
 */
export function connectionCurve(
  from: BuilderComponent,
  to: BuilderComponent,
  kind: ConnectionKind,
  routeOffsetMm?: Connection["routeOffsetMm"],
): CatmullRomCurve3 {
  const rest = CONNECTION_KINDS[kind].radius + 0.2;
  const start = endPoints(from, to, kind, rest);
  const end = endPoints(to, from, kind, rest);
  const landA = start[start.length - 1];
  const landB = end[end.length - 1];
  const headA = heading(start);
  const headB = heading(end);
  const table = routeOffsetMm
    ? rectangularTableRun(landA, headA, landB, headB, automaticHandle(landA, headA, landB, headB, rest).add(routeOffsetWorld(from, to, routeOffsetMm)))
    : automaticTableRun(landA, headA, landB, headB, rest);

  const route = new CatmullRomCurve3([...start, ...table, ...end.reverse()], false, "centripetal");
  const samples = route.getSpacedPoints(Math.max(64, Math.round(route.getLength() / 6)));
  for (const point of samples) point.y = Math.max(point.y, rest);
  return new TableConnectionCurve(samples, rest);
}

export function connectionRouteHandle(from: BuilderComponent, to: BuilderComponent, kind: ConnectionKind, routeOffsetMm?: Connection["routeOffsetMm"]): Vector3 {
  const rest = CONNECTION_KINDS[kind].radius + 0.2;
  const start = endPoints(from, to, kind, rest);
  const end = endPoints(to, from, kind, rest);
  const landA = start[start.length - 1];
  const landB = end[end.length - 1];
  const middle = automaticHandle(landA, heading(start), landB, heading(end), rest);
  return routeOffsetMm ? middle.add(routeOffsetWorld(from, to, routeOffsetMm)) : middle;
}
