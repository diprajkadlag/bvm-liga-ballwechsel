/**
 * The flight of a shuttle, seen from the side line of the court.
 *
 * Units are metres and seconds. The net stands at x = 0. Every flight goes
 * from left (x < 0) to right (x > 0); a view can mirror it. The curve comes
 * from a simple drag formula:
 *
 *   acceleration = gravity + (gravity / terminalSpeed^2) * speed^2 (against the flight)
 *
 * So the shuttle rises fast, brakes in the air and falls steeply.
 */

const GRAVITY = 9.81;
/** Speed of a shuttle that only falls. About 6.8 m/s for a feather shuttle. */
const TERMINAL_SPEED = 6.8;
const DRAG = GRAVITY / (TERMINAL_SPEED * TERMINAL_SPEED);
const TIME_STEP = 0.01;

export const COURT = {
  /** From the net to the base line. */
  half: 6.7,
  net: 1.55,
  /** Where the racket meets the shuttle. */
  strikeX: -6.5,
  strikeY: 1.9,
} as const;

export interface FlightPoint {
  x: number;
  y: number;
  time: number;
  /** Direction of the flight in metres per second. */
  vx: number;
  vy: number;
}

/** Steep for a short flight, flatter for a long one. Close wins stay low. */
const ANGLE_SHORT = 44;
const ANGLE_LONG = 38;

function simulate(speed: number, angle: number, endY: number): FlightPoint[] {
  let x = COURT.strikeX;
  let y: number = COURT.strikeY;
  let vx = speed * Math.cos(angle);
  let vy = speed * Math.sin(angle);
  let time = 0;
  const points: FlightPoint[] = [{ x, y, time, vx, vy }];

  while (time < 8) {
    const v = Math.hypot(vx, vy);
    const midX = vx - DRAG * v * vx * (TIME_STEP / 2);
    const midY = vy - (GRAVITY + DRAG * v * vy) * (TIME_STEP / 2);
    const midV = Math.hypot(midX, midY);
    x += midX * TIME_STEP;
    y += midY * TIME_STEP;
    vx -= DRAG * midV * midX * TIME_STEP;
    vy -= (GRAVITY + DRAG * midV * midY) * TIME_STEP;
    time += TIME_STEP;
    points.push({ x, y, time, vx, vy });
    if (vy < 0 && y <= endY) break;
  }
  return points;
}

/** Finds the speed that brings the shuttle to the wanted place. */
function solve(angleDegrees: number, targetX: number, endY: number): FlightPoint[] {
  const angle = (angleDegrees * Math.PI) / 180;
  let low = 4;
  let high = 140;
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2;
    const flight = simulate(middle, angle, endY);
    if (flight[flight.length - 1]!.x < targetX) low = middle;
    else high = middle;
  }
  const flight = simulate((low + high) / 2, angle, endY);
  const end = flight[flight.length - 1]!;
  end.x = targetX;
  end.y = endY;
  return flight;
}

const cache = new Map<number, FlightPoint[]>();

/** Flight over the net that lands `depth` deep in the other court (0 = net, 1 = base line). */
export function flightTo(depth: number): FlightPoint[] {
  const key = Math.round(Math.min(1, Math.max(0.05, depth)) * 50) / 50;
  let flight = cache.get(key);
  if (!flight) {
    flight = solve(
      ANGLE_SHORT + (ANGLE_LONG - ANGLE_SHORT) * key,
      key * COURT.half,
      0,
    );
    cache.set(key, flight);
  }
  return flight;
}

/** Flight that stops on the net cord: nobody won. */
export function flightToCord(): FlightPoint[] {
  let flight = cache.get(0);
  if (!flight) {
    flight = solve(ANGLE_SHORT, 0, COURT.net);
    cache.set(0, flight);
  }
  return flight;
}

/**
 * How deep a win lands. `margin` and `total` are matches (a tie) or points
 * (one discipline). 5:3 drops just behind the net, 8:0 lands on the base line.
 */
export function landingDepth(margin: number, total: number): number {
  if (margin <= 0 || total <= 0) return 0;
  const share = margin / total;
  return Math.min(0.96, Math.max(0.15, 0.15 + (0.81 * (share - 0.25)) / 0.75));
}

/** Draws a smooth line through a few of the points. */
export function smoothPath(points: readonly (readonly [number, number])[]): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return '';
  let d = `M${fix(first[0])} ${fix(first[1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]!;
    const [nextX, nextY] = points[i + 1]!;
    const endX = i === points.length - 2 ? nextX : (x + nextX) / 2;
    const endY = i === points.length - 2 ? nextY : (y + nextY) / 2;
    d += `Q${fix(x)} ${fix(y)} ${fix(endX)} ${fix(endY)}`;
  }
  return points.length < 3 ? `${d}L${fix(last[0])} ${fix(last[1])}` : d;
}

export function fix(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** Takes `count` points with the same distance in time, first and last included. */
export function thinOut<T>(points: readonly T[], count: number): T[] {
  if (points.length <= count) return [...points];
  const step = (points.length - 1) / (count - 1);
  return Array.from({ length: count }, (_, i) => points[Math.round(i * step)]!);
}

/** Part of the flight up to a share of the flight time (for a shuttle in the air). */
export function firstPart(points: readonly FlightPoint[], share: number): FlightPoint[] {
  return points.slice(0, Math.max(2, Math.round(points.length * share)));
}
