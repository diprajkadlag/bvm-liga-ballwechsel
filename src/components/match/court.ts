import {
  COURT,
  flightTo,
  smoothPath,
  thinOut,
  type FlightPoint,
} from '../../design/flightPath';
import type { ScreenPoint } from '../../design/motion';

/** Size of one drawing of the court, seen from the side line. */
export interface CourtFrame {
  width: number;
  height: number;
  /** Space at both ends, for example for the marks of the teams. */
  side: number;
}

export interface Court {
  frame: CourtFrame;
  center: number;
  floor: number;
  netTop: number;
  /** Turns metres into places on the screen. Flights go from left to right. */
  project: (points: readonly FlightPoint[]) => ScreenPoint[];
  /** The place on the floor behind the net. 0 = net, 1 = base line. */
  floorX: (depth: number) => number;
}

/** Highest point of the longest flight in metres. It touches the top of the frame. */
const TOP = Math.max(...flightTo(0.96).map((point) => point.y));

export function courtOf(frame: CourtFrame): Court {
  const center = frame.width / 2;
  const floor = frame.height - 2;
  const scaleX = (center - frame.side) / COURT.half;
  const scaleY = (floor - 4) / TOP;
  return {
    frame,
    center,
    floor,
    netTop: floor - COURT.net * scaleY,
    project: (points) =>
      points.map((point) => ({
        x: center + point.x * scaleX,
        y: floor - point.y * scaleY,
        angle: (Math.atan2(-point.vy * scaleY, point.vx * scaleX) * 180) / Math.PI,
        time: point.time,
      })),
    floorX: (depth) => center + depth * COURT.half * scaleX,
  };
}

/** Draws a flight with a few points, so an old phone stays smooth. */
export function pathOf(points: readonly ScreenPoint[], count = 14): string {
  return smoothPath(thinOut(points, count).map(({ x, y }) => [x, y] as const));
}

/** Turns the drawing of a flight around: the guest hits from right to left. */
export function mirror(court: Court): string {
  return `translate(${court.frame.width} 0) scale(-1 1)`;
}

/**
 * Moves landings apart that would hide each other, for example 21:13 and
 * 21:13. The order from the net to the base line stays.
 */
export function spread(depths: readonly number[], gap: number): number[] {
  const order = depths
    .map((depth, index) => ({ depth, index }))
    .sort((a, b) => a.depth - b.depth);
  order.forEach((item, i) => {
    const before = order[i - 1];
    if (before) item.depth = Math.max(item.depth, before.depth + gap);
  });
  // Nobody lands behind the base line
  let limit = 0.97;
  for (const item of [...order].reverse()) {
    item.depth = Math.min(item.depth, limit);
    limit = item.depth - gap;
  }
  const result = [...depths];
  for (const { depth, index } of order) result[index] = depth;
  return result;
}
