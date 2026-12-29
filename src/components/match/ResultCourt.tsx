import { useEffect, useMemo, useRef } from 'react';
import { TONE_COLOR } from '../../design/Flight';
import { firstPart, flightTo } from '../../design/flightPath';
import type { Side } from '../../design/matchView';
import { drawWhenSeen, shuttleTransform, type ScreenPoint } from '../../design/motion';
import { Shuttle } from '../../design/Shuttle';
import type { DisciplineCode } from '../../types/domain';
import { courtOf, mirror, pathOf, spread } from './court';
import type { DisciplineView } from './disciplineView';

const COURT = courtOf({ width: 360, height: 138, side: 60 });
/** 8 landings fit behind each other on one side. */
const GAP = 0.09;
const FLIGHT_MS = 900;
const PAUSE_MS = 120;

interface Flown {
  code: DisciplineCode;
  from: Side;
  color: string;
  kind: 'landed' | 'air' | 'mark';
  x: number;
  screen: ScreenPoint[];
  path: string;
}

interface ResultCourtProps {
  views: readonly DisciplineView[];
  /** Unique name of this drawing. With it, the flights start one after the other. */
  drawKey?: string;
  /** This discipline stays strong, all others step back. */
  active?: DisciplineCode | null;
}

/** True when at least one discipline has a flight. Before that the court is empty. */
export function hasFlights(views: readonly DisciplineView[]): boolean {
  return views.some(({ flight }) => flight.kind !== 'coming' && flight.kind !== 'none');
}

/**
 * The whole match on one court: every discipline is one flight. A person can
 * count the result: 6:2 is six flights from the left and two from the right.
 * Clear wins land deep, close wins drop just behind the net.
 */
export function ResultCourt({ views, drawKey, active = null }: ResultCourtProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const flights = useMemo(() => collect(views), [views]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!drawKey || !svg) return undefined;
    const signature = flights.map(({ code, from, x }) => `${code}${from}${x}`).join();
    return drawWhenSeen(svg, `${drawKey}|${signature}`, () =>
      Array.from(svg.querySelectorAll<SVGGElement>('[data-flight]')).flatMap((group, i) => {
        const line = group.querySelector<SVGPathElement>('path');
        const flight = flights[i];
        return line && flight && flight.kind !== 'mark'
          ? [
              {
                line,
                points: flight.screen,
                duration: FLIGHT_MS,
                delay: i * PAUSE_MS,
                shuttle: group.querySelector<SVGGElement>('[data-shuttle]'),
              },
            ]
          : [];
      }),
    );
  }, [drawKey, flights]);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${COURT.frame.width} ${COURT.frame.height}`}
      className="bw-flight bw-result"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={`M0 ${COURT.floor}H${COURT.frame.width}`}
        stroke="var(--line)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d={`M${COURT.center} ${COURT.floor}V${COURT.netTop}`}
        stroke="var(--ink)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {flights.map((flight) => {
        const end = flight.screen[flight.screen.length - 1];
        return (
          <g
            key={flight.code}
            data-flight=""
            className={active && active !== flight.code ? 'is-behind' : undefined}
            transform={flight.from === 'guest' ? mirror(COURT) : undefined}
          >
            {flight.path && (
              <path
                d={flight.path}
                pathLength={1}
                fill="none"
                stroke={flight.color}
                strokeWidth={active === flight.code ? 3 : 1.9}
                strokeLinecap="round"
              />
            )}
            {flight.kind === 'mark' ? (
              <circle
                cx={flight.x}
                cy={COURT.floor - 4.6}
                r="3.9"
                fill="var(--air)"
                stroke={flight.color}
                strokeWidth="1.9"
              />
            ) : (
              end && (
                <g
                  data-shuttle=""
                  transform={shuttleTransform({
                    ...end,
                    y: flight.kind === 'landed' ? end.y - 2.9 : end.y,
                  })}
                >
                  <Shuttle
                    color={flight.color}
                    scale={flight.kind === 'air' ? 1.05 : 0.78}
                    isLive={flight.kind === 'air'}
                  />
                </g>
              )
            )}
          </g>
        );
      })}
    </svg>
  );
}

function collect(views: readonly DisciplineView[]): Flown[] {
  const done = views.flatMap((view) =>
    view.flight.kind === 'landed' || view.flight.kind === 'walkover'
      ? [{ view, flight: view.flight, depth: view.flight.depth }]
      : [],
  );
  for (const side of ['home', 'guest'] as const) {
    const own = done.filter((item) => item.flight.from === side);
    spread(
      own.map((item) => item.depth),
      GAP,
    ).forEach((depth, i) => {
      own[i]!.depth = depth;
    });
  }
  const landed = done.map(({ view, flight, depth }): Flown => {
    const isMark = flight.kind === 'walkover';
    const screen = isMark ? [] : COURT.project(flightTo(depth));
    return {
      code: view.match.code,
      from: flight.from,
      color: TONE_COLOR[flight.tone],
      kind: isMark ? 'mark' : 'landed',
      x: COURT.floorX(depth),
      screen,
      path: screen.length > 0 ? pathOf(screen, 16) : '',
    };
  });
  // Running matches: the shuttles are on their way, one behind the other
  const air = views
    .flatMap((view) => (view.flight.kind === 'air' ? [{ view, flight: view.flight }] : []))
    .map(({ view, flight }, i): Flown => {
      const whole = flightTo(Math.max(0.3, flight.depth));
      const screen = COURT.project(firstPart(whole, 0.48 + (i % 3) * 0.13));
      return {
        code: view.match.code,
        from: flight.from,
        color: TONE_COLOR[flight.tone],
        kind: 'air',
        x: screen[screen.length - 1]!.x,
        screen,
        path: pathOf(screen, 12),
      };
    });
  return [...landed, ...air];
}
