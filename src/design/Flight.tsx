import { useEffect, useMemo, useRef } from 'react';
import {
  COURT,
  firstPart,
  flightTo,
  flightToCord,
  smoothPath,
  thinOut,
  type FlightPoint,
} from './flightPath';
import type { FlightSpec, Side, Tone } from './matchView';
import { drawWhenSeen, flyOnce, shuttleTransform, type ScreenPoint } from './motion';
import { Shuttle } from './Shuttle';

/**
 * One match as one flight, seen from the side line: home left, guest right,
 * the net in the middle. The place of the shuttle is the result:
 * on the floor = finished, in the air = live, on the cord = draw,
 * only a start point = still to come.
 */

export type CourtSize = 'row' | 'card' | 'hero';

interface CourtBox {
  width: number;
  height: number;
  /** Space at both ends for the marks of the teams. */
  side: number;
  line: number;
  shuttle: number;
  duration: number;
}

export const COURT_BOX: Record<CourtSize, CourtBox> = {
  row: { width: 96, height: 40, side: 5, line: 1.9, shuttle: 0.62, duration: 560 },
  card: { width: 360, height: 84, side: 45, line: 2.5, shuttle: 1, duration: 780 },
  hero: { width: 360, height: 128, side: 62, line: 3, shuttle: 1.3, duration: 1100 },
};

export const TONE_COLOR: Record<Tone, string> = {
  bvm: 'var(--bvm)',
  opponent: 'var(--opponent)',
  neutral: 'var(--ink)',
};

/** Highest point of the longest flight in metres. It touches the top of the box. */
const TOP = Math.max(...flightTo(0.96).map((p) => p.y));
const LONGEST = flightTo(0.96)[flightTo(0.96).length - 1]!.time;

interface FlightProps {
  flight: FlightSpec;
  size?: CourtSize;
  /** Text for screen readers. Without it the drawing is hidden from them. */
  label?: string;
  /** Unique name of this flight. With it, the flight draws itself once. */
  drawKey?: string;
  /** Row size only: the list draws one long net, so the row leaves it out. */
  hideNet?: boolean;
  /** Live only: a new count sends the shuttle over the net once. */
  point?: { side: Side; count: number };
  /** Lower box height when there is no flight (e.g. cancelled match). */
  isCompact?: boolean;
  className?: string;
}

export function Flight({
  flight,
  size = 'card',
  label,
  drawKey,
  hideNet = false,
  point,
  isCompact = false,
  className = '',
}: FlightProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const lineRef = useRef<SVGPathElement>(null);
  const shuttleRef = useRef<SVGGElement>(null);
  const box = useMemo(() => {
    const baseBox = COURT_BOX[size];
    return isCompact && flight.kind === 'none'
      ? { ...baseBox, height: size === 'hero' ? 60 : 44 }
      : baseBox;
  }, [flight.kind, isCompact, size]);
  const floor = box.height - 2;
  const center = box.width / 2;

  const scene = useMemo(() => {
    const scaleX = (center - box.side) / COURT.half;
    const scaleY = (floor - box.line * 1.5) / TOP;
    const project = (p: FlightPoint): ScreenPoint => ({
      x: center + p.x * scaleX,
      y: floor - p.y * scaleY,
      angle: (Math.atan2(-p.vy * scaleY, p.vx * scaleX) * 180) / Math.PI,
      time: p.time,
    });
    const line = (points: readonly FlightPoint[], count: number) =>
      smoothPath(
        thinOut(points, count).map((p) => {
          const { x, y } = project(p);
          return [x, y] as const;
        }),
      );
    const netTop = floor - Math.max(COURT.net * scaleY, size === 'row' ? 8 : 0);

    let points: FlightPoint[] = [];
    let solid = '';
    let dotted = '';
    let mark: { x: number; y: number } | null = null;

    switch (flight.kind) {
      case 'landed':
        points = flightTo(flight.depth);
        solid = line(points, 16);
        break;
      case 'cord':
        points = flightToCord();
        solid = line(points, 14);
        break;
      case 'air': {
        points = firstPart(flightTo(Math.max(0.3, flight.depth)), 0.6);
        if (flight.known) solid = line(points, 12);
        else dotted = line(points, 12);
        break;
      }
      case 'walkover':
        mark = { x: center + flight.depth * COURT.half * scaleX, y: floor };
        break;
      case 'coming': {
        const whole = flightTo(0.4);
        const beforeNet = whole.filter((p) => p.x < 0);
        dotted = line(beforeNet.slice(Math.round(beforeNet.length * 0.06)), 10);
        mark = { x: center + COURT.strikeX * scaleX, y: floor - COURT.strikeY * scaleY };
        break;
      }
      case 'lost': {
        const whole = flightTo(0.4);
        const net = whole.findIndex((p) => p.x > 0);
        solid = line(whole.slice(0, net + 1), 10);
        dotted = line(whole.slice(net), 10);
        break;
      }
      case 'none':
        break;
    }
    const end = points[points.length - 1];
    return {
      project,
      screen: points.map(project),
      solid,
      dotted,
      mark,
      netTop,
      tip: end ? project(end) : null,
    };
  }, [box, center, flight, floor, size]);

  const tone: Tone =
    flight.kind === 'landed' || flight.kind === 'walkover' || flight.kind === 'air'
      ? flight.tone
      : 'neutral';
  const color = flight.kind === 'lost' ? 'var(--ink-soft)' : TONE_COLOR[tone];
  const isMirrored = 'from' in flight && flight.from === 'guest';
  const isLive = flight.kind === 'air' && flight.known;

  const { screen, solid } = scene;
  useEffect(() => {
    const svg = svgRef.current;
    const line = lineRef.current;
    const end = screen[screen.length - 1];
    if (!drawKey || !svg || !line || !end) return undefined;
    return drawWhenSeen(svg, `${drawKey}|${solid}`, () => [
      {
        line,
        shuttle: shuttleRef.current,
        points: screen,
        duration: box.duration * (0.5 + (0.5 * end.time) / LONGEST),
      },
    ]);
  }, [box.duration, drawKey, screen, solid]);

  const { project } = scene;
  const from = 'from' in flight ? flight.from : 'home';
  const pointCount = point?.count ?? 0;
  const pointSide = point?.side;
  useEffect(() => {
    if (!pointCount || !shuttleRef.current) return;
    const way = flightTo(0.55).map(project);
    flyOnce(
      shuttleRef.current,
      pointSide === from
        ? way
        : way.map((p) => ({ ...p, x: box.width - p.x, angle: 180 - p.angle })),
    );
    // Only a new point starts a flight, not a new place of the shuttle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointCount]);

  // The shuttle lies on the floor, not in it
  const lift = flight.kind === 'landed' ? 3.4 * box.shuttle : 0;
  // An upcoming match only draws a low dotted start arc: crop empty sky on cards
  const cropTop =
    isCompact && size === 'card' && flight.kind === 'coming' ? 24 : 0;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 ${cropTop} ${box.width} ${box.height - cropTop}`}
      className={`bw-flight ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <path
        d={`M0 ${floor}H${box.width}`}
        stroke="var(--line)"
        strokeWidth={box.line * 0.6}
        strokeDasharray={flight.kind === 'none' ? '1 6' : undefined}
        strokeLinecap="round"
      />
      {!hideNet && flight.kind !== 'none' && (
        <path
          d={`M${center} ${floor}V${scene.netTop}`}
          stroke="var(--ink)"
          strokeWidth={box.line}
          strokeLinecap="round"
        />
      )}
      {(() => {
        const inner = (
          <>
            {scene.dotted && (
              <path
                d={scene.dotted}
                fill="none"
                stroke={flight.kind === 'coming' ? 'var(--ink)' : color}
                strokeWidth={box.line * 0.72}
                strokeDasharray={`0.1 ${box.line * 2.1}`}
                strokeLinecap="round"
              />
            )}
            {solid && (
              <path
                ref={lineRef}
                d={solid}
                pathLength={1}
                fill="none"
                stroke={color}
                strokeWidth={box.line}
                strokeLinecap="round"
              />
            )}
            {scene.mark && (
              <circle
                cx={scene.mark.x}
                cy={scene.mark.y - (flight.kind === 'walkover' ? 5 * box.shuttle : 0)}
                r={4.2 * box.shuttle}
                fill="var(--air)"
                stroke={flight.kind === 'coming' ? 'var(--ink)' : color}
                strokeWidth={box.line * 0.8}
              />
            )}
            {scene.tip && (
              <g
                ref={shuttleRef}
                transform={shuttleTransform({ ...scene.tip, y: scene.tip.y - lift })}
              >
                <Shuttle color={color} scale={box.shuttle} isLive={isLive} />
              </g>
            )}
          </>
        );
        return isMirrored ? (
          <g transform={`translate(${box.width} 0) scale(-1 1)`}>{inner}</g>
        ) : (
          inner
        );
      })()}
    </svg>
  );
}
