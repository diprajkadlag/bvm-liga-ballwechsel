import {
  COURT,
  firstPart,
  flightTo,
  flightToCord,
  smoothPath,
  thinOut,
  type FlightPoint,
} from './flightPath';
import type { FlightSpec, Tone } from './matchView';

/**
 * The season as one rally along one net. The view is from above the side
 * line: BVM stands near (below the net line), the opponents stand far (above).
 *
 *   lands above the net = BVM won     (crimson)
 *   lands below the net = BVM lost    (steel blue)
 *   hangs on the cord   = draw        (ink)
 *   distance to the net = size of the win
 *
 * A lane is one match. Its x goes from 0 to 1 and is stretched later, its y is
 * in pixels from the foot of the net (negative = up).
 */

export interface LanePoint {
  u: number;
  y: number;
}

export interface Lane {
  tone: Tone;
  /** Drawn flight. Empty when nobody played. */
  solid: LanePoint[];
  dotted: LanePoint[];
  /** Seconds after the hit for each point of `solid`, for the drawing motion. */
  times: number[];
  /** Mark at the end (played) or at the start (still to come). */
  mark: (LanePoint & { kind: 'dot' | 'ring' | 'cross' }) | null;
  /** The shuttle is in the air. */
  isLive: boolean;
  top: number;
  bottom: number;
}

export interface RallyScale {
  /** Depth of one half of the court in pixels. */
  half: number;
  /** Pixels for one metre of height. */
  height: number;
  /** Where BVM and the opponents hit the shuttle, from the net. */
  near: number;
  far: number;
  points: number;
}

export const STRIP: RallyScale = { half: 80, height: 7.4, near: 30, far: 28, points: 14 };
/** Large screens have room for a deeper court. */
export const STRIP_WIDE: RallyScale = {
  half: 120,
  height: 11.5,
  near: 44,
  far: 40,
  points: 16,
};
export const SPARK: RallyScale = { half: 17, height: 1.5, near: 7, far: 6, points: 7 };

export function netHeight(scale: RallyScale): number {
  return COURT.net * scale.height;
}

/** Screen position of one point of a flight inside its lane. */
export function toLane(
  point: FlightPoint,
  targetX: number,
  startY: number,
  endY: number,
  endHeight: number,
  scale: RallyScale,
): LanePoint {
  const u = (point.x - COURT.strikeX) / (targetX - COURT.strikeX);
  const straight = COURT.strikeY * (1 - u) + endHeight * u;
  return {
    u,
    y: startY + (endY - startY) * u - (point.y - straight) * scale.height,
  };
}

export function buildLane(spec: FlightSpec, scale: RallyScale): Lane {
  const tone: Tone =
    spec.kind === 'landed' || spec.kind === 'walkover' || spec.kind === 'air'
      ? spec.tone
      : 'neutral';
  const isLost = tone === 'opponent';
  const startY = isLost ? -scale.far : scale.near;
  const lane: Lane = {
    tone,
    solid: [],
    dotted: [],
    times: [],
    mark: null,
    isLive: false,
    top: 0,
    bottom: 0,
  };
  const over = (depth: number, points: readonly FlightPoint[]): LanePoint[] =>
    points.map((p) =>
      toLane(
        p,
        depth * COURT.half,
        startY,
        (isLost ? 1 : -1) * depth * scale.half,
        0,
        scale,
      ),
    );

  switch (spec.kind) {
    case 'landed': {
      const flight = thinOut(flightTo(spec.depth), scale.points);
      lane.times = flight.map((p) => p.time);
      lane.solid = over(spec.depth, flight);
      lane.mark = { ...lane.solid[lane.solid.length - 1]!, kind: 'dot' };
      break;
    }
    case 'cord': {
      const flight = thinOut(flightToCord(), scale.points);
      lane.times = flight.map((p) => p.time);
      lane.solid = flight.map((p) =>
        toLane(p, 0, startY, -netHeight(scale), COURT.net, scale),
      );
      lane.mark = { ...lane.solid[lane.solid.length - 1]!, kind: 'dot' };
      break;
    }
    case 'air': {
      const depth = Math.max(0.35, spec.depth);
      const flight = thinOut(firstPart(flightTo(depth), 0.6), scale.points);
      const points = over(depth, flight);
      if (spec.known) {
        lane.times = flight.map((p) => p.time);
        lane.solid = points;
      } else {
        lane.dotted = points;
      }
      lane.mark = { ...points[points.length - 1]!, kind: 'dot' };
      lane.isLive = spec.known;
      break;
    }
    case 'walkover':
      lane.mark = {
        u: 0.6,
        y: (isLost ? 1 : -1) * spec.depth * scale.half,
        kind: 'ring',
      };
      break;
    case 'coming': {
      // Only the way up to the cord: nobody knows yet what happens after it
      const points = over(0.4, flightTo(0.4)).filter((p) => p.y > -netHeight(scale));
      lane.dotted = thinOut(points.slice(Math.round(points.length * 0.22)), 6);
      lane.mark = { ...points[0]!, kind: 'ring' };
      break;
    }
    case 'lost': {
      const whole = flightTo(0.4);
      const net = whole.findIndex((p) => p.x > 0);
      const flight = thinOut(whole.slice(0, net + 1), scale.points);
      lane.times = flight.map((p) => p.time);
      lane.solid = over(0.4, flight);
      lane.dotted = over(0.4, thinOut(whole.slice(net), 6));
      break;
    }
    case 'none':
      lane.mark = { u: 0.5, y: scale.near, kind: 'cross' };
      break;
  }

  const ys = [...lane.solid, ...lane.dotted, ...(lane.mark ? [lane.mark] : [])].map((p) => p.y);
  lane.top = Math.min(0, ...ys);
  lane.bottom = Math.max(0, ...ys);
  return lane;
}

/** Air at both ends of a lane. The open window gets a little more. */
export function laneX(u: number, width: number): number {
  const air = width * 0.08 + Math.min(11, Math.max(0, width - 40) * 0.12);
  return air + u * (width - 2 * air);
}

export function lanePath(points: readonly LanePoint[], width: number, x = 0, y = 0): string {
  return smoothPath(points.map((p) => [x + laneX(p.u, width), y + p.y] as const));
}
