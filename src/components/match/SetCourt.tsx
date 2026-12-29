import { useEffect, useMemo, useRef } from 'react';
import { TONE_COLOR } from '../../design/Flight';
import { firstPart, flightTo } from '../../design/flightPath';
import type { Side, Tone } from '../../design/matchView';
import {
  drawWhenSeen,
  flyOnce,
  shuttleTransform,
  type ScreenPoint,
} from '../../design/motion';
import { Shuttle } from '../../design/Shuttle';
import { courtOf, mirror, pathOf, spread } from './court';
import type { DisciplineView } from './disciplineView';

const COURT = courtOf({ width: 360, height: 62, side: 9 });
const BASE_LINE = 0.95;
const SHUTTLE = 0.8;
/** One set after the other, like the match itself. */
const SET_MS = 520;
const SET_PAUSE_MS = 330;

interface SetFlight {
  /** early = a set before the last one, last = the set that decided the match */
  kind: 'early' | 'last' | 'air';
  from: Side;
  color: string;
  isLive: boolean;
  screen: ScreenPoint[];
  path: string;
}

/**
 * How deep a set lands: one more point of difference is one more step away
 * from the net. 21:19 drops just behind the net, 21:0 on the base line.
 */
function setDepth(home: number, guest: number): number {
  const margin = Math.min(21, Math.max(2, Math.abs(home - guest)));
  return 0.13 + ((margin - 2) / 19) * 0.82;
}

interface SetCourtProps {
  view: DisciplineView;
  /** BVM plays at home, on the left side. */
  isHome: boolean;
  /** Unique name of this drawing. With it, the sets draw themselves once. */
  drawKey?: string;
  /** Live only: a new count sends the shuttle over the net once. */
  point?: { side: Side; count: number };
}

/**
 * One discipline on its court: every set is one flight from the side that won
 * it. The last set always belongs to the winner of the match, so it is the
 * strong line with the shuttle. The sets before it are thin, with a point where
 * they touched the floor.
 */
export function SetCourt({ view, isHome, drawKey, point }: SetCourtProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const airRef = useRef<SVGGElement>(null);
  const lastPointCount = useRef(0);
  const { state, winner, missing, sets } = view;

  const flights = useMemo<SetFlight[]>(() => {
    const colorOf = (side: Side | null): string => {
      const tone: Tone =
        side === null ? 'neutral' : (side === 'home') === isHome ? 'bvm' : 'opponent';
      return TONE_COLOR[tone];
    };
    const flown = sets.filter((set) => !set.isAwarded);
    // Two sets on the same side must not hide each other
    const depths = flown.map((set) => setDepth(set.home, set.guest));
    for (const side of ['home', 'guest'] as const) {
      const own = flown.flatMap((set, i) => (set.side === side ? [i] : []));
      spread(
        own.map((i) => depths[i]!),
        0.07,
      ).forEach((depth, k) => {
        depths[own[k]!] = depth;
      });
    }
    return flown.map((set, i) => {
      const isInAir = set.isRunning || (state === 'undecided' && i === flown.length - 1);
      const whole = flightTo(isInAir ? Math.max(0.3, depths[i]!) : depths[i]!);
      const screen = COURT.project(isInAir ? firstPart(whole, 0.6) : whole);
      return {
        kind: isInAir ? 'air' : state === 'played' && i === flown.length - 1 ? 'last' : 'early',
        from: set.side ?? 'home',
        color: colorOf(set.side),
        isLive: set.isRunning,
        screen,
        path: pathOf(screen),
      };
    });
  }, [isHome, sets, state]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!drawKey || !svg || flights.length === 0) return undefined;
    const signature = flights.map((flight) => flight.from + flight.path).join('|');
    return drawWhenSeen(svg, `${drawKey}|${signature}`, () =>
      Array.from(svg.querySelectorAll<SVGGElement>('[data-flight]')).flatMap((group, i) => {
        const line = group.querySelector<SVGPathElement>('path');
        const flight = flights[i];
        return line && flight
          ? [
              {
                line,
                points: flight.screen,
                duration: SET_MS,
                delay: i * SET_PAUSE_MS,
                shuttle: group.querySelector<SVGGElement>('[data-shuttle]'),
                mark: group.querySelector<SVGElement>('circle'),
              },
            ]
          : [];
      }),
    );
  }, [drawKey, flights]);

  useEffect(() => {
    const count = point?.count ?? 0;
    if (!count || count === lastPointCount.current || !airRef.current) return;
    lastPointCount.current = count;
    const airFrom = flights.find((flight) => flight.kind === 'air')?.from;
    const way = COURT.project(flightTo(0.55));
    flyOnce(
      airRef.current,
      point?.side === airFrom
        ? way
        : way.map((p) => ({ ...p, x: COURT.frame.width - p.x, angle: 180 - p.angle })),
    );
  }, [flights, point]);

  const hasNet = state !== 'none';
  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${COURT.frame.width} ${COURT.frame.height}`}
      className="bw-flight"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={`M0 ${COURT.floor}H${COURT.frame.width}`}
        stroke="var(--line)"
        strokeWidth="1.4"
        strokeDasharray={hasNet ? undefined : '1 6'}
        strokeLinecap="round"
      />
      {hasNet && (
        <path
          d={`M${COURT.center} ${COURT.floor}V${COURT.netTop}`}
          stroke="var(--ink)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      )}
      {missing && winner && (
        <g transform={winner === 'guest' ? mirror(COURT) : undefined}>
          <circle
            cx={COURT.floorX(BASE_LINE)}
            cy={COURT.floor - 4.4}
            r="4.2"
            fill="var(--bw-court-bg, var(--air))"
            stroke={TONE_COLOR[(winner === 'home') === isHome ? 'bvm' : 'opponent']}
            strokeWidth="2"
          />
        </g>
      )}
      {flights.map((flight, i) => {
        const end = flight.screen[flight.screen.length - 1]!;
        return (
          <g
            key={i}
            data-flight=""
            transform={flight.from === 'guest' ? mirror(COURT) : undefined}
          >
            <path
              d={flight.path}
              pathLength={1}
              fill="none"
              stroke={flight.color}
              strokeWidth={flight.kind === 'early' ? 1.3 : 2.5}
              strokeLinecap="round"
            />
            {flight.kind === 'early' ? (
              <circle cx={end.x} cy={COURT.floor} r="3.2" fill={flight.color} />
            ) : (
              <g
                ref={flight.kind === 'air' ? airRef : undefined}
                data-shuttle=""
                transform={shuttleTransform({
                  ...end,
                  y: flight.kind === 'last' ? end.y - 2.8 : end.y,
                })}
              >
                <Shuttle color={flight.color} scale={SHUTTLE} isLive={flight.isLive} />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
