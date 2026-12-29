import { useEffect, useMemo, useRef } from 'react';
import {
  COURT,
  firstPart,
  fix,
  flightTo,
  smoothPath,
  thinOut,
  type FlightPoint,
} from '../../design/flightPath';
import {
  prefersReducedMotion,
  shuttleTransform,
  type ScreenPoint,
} from '../../design/motion';
import { Shuttle } from '../../design/Shuttle';
import { getSetWinner } from '../../domain/scoring';
import type { DisciplineOutcome, SetScore } from '../../types/domain';
import type { ScoreSide } from './rally';

interface ScorerCourtProps {
  currentSet: SetScore;
  outcome: DisciplineOutcome;
  /** Which logical side stands on the left of the screen. */
  leftSide: ScoreSide;
  isHomeBvm: boolean;
  /** Point-by-point order of the active set (empty if typed manually). */
  points: readonly ScoreSide[];
  /** Increments on each live point tap to fly one shuttle over the net. */
  flightEvent: { side: ScoreSide; count: number } | null;
}

const WIDTH = 360;
const HEIGHT = 100;
const FLOOR = 88;
const CENTER = WIDTH / 2;
const SIDE_PAD = 24;
const TOP_METRES = Math.max(...flightTo(0.96).map((p) => p.y));

const SCALE_X = (CENTER - SIDE_PAD) / COURT.half;
const SCALE_Y = (FLOOR - 10) / TOP_METRES;
const NET_TOP = FLOOR - Math.max(COURT.net * SCALE_Y, 24);

function projectPoint(p: FlightPoint): ScreenPoint {
  return {
    x: CENTER + p.x * SCALE_X,
    y: FLOOR - p.y * SCALE_Y,
    angle: (Math.atan2(-p.vy * SCALE_Y, p.vx * SCALE_X) * 180) / Math.PI,
    time: p.time,
  };
}

function mirrorPoint(p: ScreenPoint): ScreenPoint {
  return {
    ...p,
    x: WIDTH - p.x,
    angle: 180 - p.angle,
  };
}

function colorFor(side: ScoreSide, isHomeBvm: boolean): string {
  return (side === 'home') === isHomeBvm ? 'var(--bvm)' : 'var(--opponent)';
}

/**
 * The badminton court from the side, with the net in the middle.
 * Every scored point launches one lopsided shuttle flight over the net,
 * and the landing-point strip below shows every rally and run at a glance.
 */
export function ScorerCourt({
  currentSet,
  outcome,
  leftSide,
  isHomeBvm,
  points,
  flightEvent,
}: ScorerCourtProps) {
  const pathRef = useRef<SVGPathElement>(null);
  const shuttleRef = useRef<SVGGElement>(null);

  const rightSide: ScoreSide = leftSide === 'home' ? 'away' : 'home';
  const leftColor = colorFor(leftSide, isHomeBvm);
  const rightColor = colorFor(rightSide, isHomeBvm);
  const setWinner = getSetWinner(currentSet);

  const isWalkover =
    outcome === 'home_walkover_win' ||
    outcome === 'away_walkover_win' ||
    outcome === 'double_walkover';

  const walkoverWinner: ScoreSide | null =
    outcome === 'home_walkover_win'
      ? 'home'
      : outcome === 'away_walkover_win'
        ? 'away'
        : null;

  // Decide which flight curve stands on the court right now
  const activeFlight = useMemo(() => {
    if (isWalkover) return null;

    const total = currentSet.home + currentSet.away;
    const margin = Math.abs(currentSet.home - currentSet.away);

    if (setWinner) {
      // Finished set: deep landing for a clear win, just behind the net for 21:19
      const depth = Math.min(0.95, Math.max(0.18, 0.18 + (margin / 21) * 0.78));
      const raw = flightTo(depth).map(projectPoint);
      const fromRight = setWinner === rightSide;
      const screen = fromRight ? raw.map(mirrorPoint) : raw;
      const d = smoothPath(thinOut(screen, 16).map((p) => [p.x, p.y] as const));
      const end = screen[screen.length - 1]!;
      return {
        kind: 'landed' as const,
        screen,
        d,
        tip: { ...end, y: end.y - 3.4 },
        color: colorFor(setWinner, isHomeBvm),
        isLive: false,
      };
    }

    const latestScorer: ScoreSide | null =
      flightEvent?.side ??
      points.at(-1) ??
      (total > 0
        ? currentSet.home >= currentSet.away
          ? 'home'
          : 'away'
        : null);

    if (latestScorer && total > 0) {
      // Active rally / latest point: lands deeper as lead widens
      const depth = Math.min(0.86, Math.max(0.32, 0.36 + (margin / 14) * 0.48));
      const raw = flightTo(depth).map(projectPoint);
      const fromRight = latestScorer === rightSide;
      const screen = fromRight ? raw.map(mirrorPoint) : raw;
      const d = smoothPath(thinOut(screen, 16).map((p) => [p.x, p.y] as const));
      const end = screen[screen.length - 1]!;
      return {
        kind: 'point' as const,
        screen,
        d,
        tip: { ...end, y: end.y - 3.2 },
        color: colorFor(latestScorer, isHomeBvm),
        isLive: true,
      };
    }

    // 0:0 before first point: dotted opening arc toward the net
    const opening = firstPart(flightTo(0.42), 0.45).map(projectPoint);
    const d = smoothPath(thinOut(opening, 10).map((p) => [p.x, p.y] as const));
    return {
      kind: 'ready' as const,
      screen: opening,
      d,
      tip: opening[0]!,
      color: 'var(--ink)',
      isLive: false,
    };
  }, [isWalkover, currentSet, setWinner, rightSide, isHomeBvm, flightEvent, points]);

  // Animate one crisp shuttle flight over the net whenever a point is tapped
  const flightCount = flightEvent?.count ?? 0;
  useEffect(() => {
    if (!flightCount || !activeFlight || activeFlight.kind === 'ready') return;
    if (prefersReducedMotion()) return;
    const line = pathRef.current;
    const shuttle = shuttleRef.current;
    const pts = activeFlight.screen;
    if (!line || !shuttle || pts.length < 2 || typeof line.animate !== 'function') {
      return;
    }

    const lengths = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      lengths.push(lengths[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
    }
    const whole = lengths[lengths.length - 1] || 1;
    const endTime = pts[pts.length - 1]!.time || 1;
    const steps = thinOut(
      pts.map((pt, i) => ({
        pt,
        share: lengths[i]! / whole,
        offset: Math.min(1, pt.time / endTime),
      })),
      14,
    );

    const timing: KeyframeAnimationOptions = {
      duration: 420,
      easing: 'linear',
    };

    const lineAnim = line.animate(
      steps.map(({ share, offset }) => ({
        offset,
        strokeDasharray: '1 2',
        strokeDashoffset: String(1.02 - share * 1.02),
      })),
      timing,
    );
    const shuttleAnim = shuttle.animate(
      steps.map(({ pt, offset }) => ({
        offset,
        transform: `translate(${fix(pt.x)}px, ${fix(pt.y - 3.2)}px) rotate(${fix(pt.angle)}deg)`,
      })),
      timing,
    );

    return () => {
      lineAnim.cancel();
      shuttleAnim.cancel();
    };
    // Trigger strictly on a new point tap
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flightCount]);

  // Compute the landing-point course for the active set
  const course = useMemo(() => {
    if (points.length === 0) return null;
    const pad = 12;
    const usable = WIDTH - pad * 2;
    const count = points.length;
    const step = count === 1 ? 0 : Math.min(14, usable / Math.max(1, count - 1));
    const startX =
      count * step < usable ? (WIDTH - (count - 1) * step) / 2 : pad;

    let homeSoFar = 0;
    let awaySoFar = 0;
    let intervalIndex: number | null = null;

    const nodes = points.map((side, index) => {
      if (side === 'home') homeSoFar += 1;
      else awaySoFar += 1;
      if (
        intervalIndex === null &&
        (homeSoFar === 11 || awaySoFar === 11)
      ) {
        intervalIndex = index;
      }
      const isLeft = side === leftSide;
      return {
        x: startX + index * step,
        y: isLeft ? 7 : 21,
        side,
        isLeft,
        color: colorFor(side, isHomeBvm),
      };
    });

    // Connect consecutive points by the same side so runs pop out at a glance
    const runs: { x1: number; x2: number; y: number; color: string }[] = [];
    let runStart = 0;
    for (let i = 1; i <= nodes.length; i++) {
      if (i === nodes.length || nodes[i]!.side !== nodes[runStart]!.side) {
        if (i - runStart >= 2) {
          runs.push({
            x1: nodes[runStart]!.x,
            x2: nodes[i - 1]!.x,
            y: nodes[runStart]!.y,
            color: nodes[runStart]!.color,
          });
        }
        runStart = i;
      }
    }

    return { nodes, runs, intervalIndex };
  }, [points, leftSide, isHomeBvm]);

  // Walkover landing ring coordinates
  const walkoverMarkX = walkoverWinner
    ? walkoverWinner === leftSide
      ? CENTER + 0.85 * COURT.half * SCALE_X
      : CENTER - 0.85 * COURT.half * SCALE_X
    : null;

  return (
    <div className="bw-sc-stage">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="bw-sc-court-svg"
        aria-hidden="true"
        focusable="false"
      >
        {/* Floor baseline */}
        <path
          d={`M8 ${FLOOR}H${WIDTH - 8}`}
          stroke="var(--line)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Short service line ticks */}
        <path
          d={`M${fix(CENTER - 1.98 * SCALE_X)} ${FLOOR - 2}V${FLOOR + 3}M${fix(CENTER + 1.98 * SCALE_X)} ${FLOOR - 2}V${FLOOR + 3}`}
          stroke="var(--line)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/* Subtle side-color baseline markers */}
        <circle cx="14" cy={FLOOR} r="3" fill={leftColor} />
        <circle cx={WIDTH - 14} cy={FLOOR} r="3" fill={rightColor} />

        {/* The net standing in the middle */}
        {outcome !== 'double_walkover' && (
          <path
            d={`M${CENTER} ${FLOOR}V${fix(NET_TOP)}`}
            stroke="var(--ink)"
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}

        {/* Walkover landing mark */}
        {walkoverWinner && walkoverMarkX !== null && (
          <circle
            cx={fix(walkoverMarkX)}
            cy={FLOOR - 5.5}
            r="5"
            fill="var(--air)"
            stroke={colorFor(walkoverWinner, isHomeBvm)}
            strokeWidth="2.4"
          />
        )}

        {/* Ready (0:0) dotted arc */}
        {activeFlight && activeFlight.kind === 'ready' && (
          <>
            <path
              d={activeFlight.d}
              fill="none"
              stroke="var(--ink)"
              strokeWidth="1.8"
              strokeDasharray="0.1 5.5"
              strokeLinecap="round"
            />
            <circle
              cx={fix(activeFlight.tip.x)}
              cy={fix(activeFlight.tip.y)}
              r="4.2"
              fill="var(--air)"
              stroke="var(--ink)"
              strokeWidth="2"
            />
          </>
        )}

        {/* Active / landed shuttle flight */}
        {activeFlight && activeFlight.kind !== 'ready' && (
          <>
            <path
              ref={pathRef}
              d={activeFlight.d}
              pathLength={1}
              fill="none"
              stroke={activeFlight.color}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <g ref={shuttleRef} transform={shuttleTransform(activeFlight.tip)}>
              <Shuttle
                color={activeFlight.color}
                scale={1.08}
                isLive={activeFlight.isLive}
              />
            </g>
          </>
        )}
      </svg>

      {/* Course of the set: one line of landing points showing runs at a glance */}
      {course && (
        <svg
          viewBox={`0 0 ${WIDTH} 28`}
          className="bw-sc-course-svg"
          role="img"
          aria-label={`Satzverlauf: ${points.length} Ballwechsel`}
          focusable="false"
        >
          <line
            x1="8"
            y1="14"
            x2={WIDTH - 8}
            y2="14"
            stroke="var(--line)"
            strokeWidth="1.2"
          />
          {course.intervalIndex !== null && (
            <g>
              <line
                x1={fix(course.nodes[course.intervalIndex]!.x)}
                y1="2"
                x2={fix(course.nodes[course.intervalIndex]!.x)}
                y2="26"
                stroke="var(--ink-soft)"
                strokeWidth="1.2"
                strokeDasharray="2 2"
              />
              <rect
                x={fix(course.nodes[course.intervalIndex]!.x - 7)}
                y="9.5"
                width="14"
                height="9"
                rx="3"
                fill="var(--air)"
              />
              <text
                x={fix(course.nodes[course.intervalIndex]!.x)}
                y="16.5"
                textAnchor="middle"
                className="bw-sc-course-label"
              >
                11
              </text>
            </g>
          )}
          {course.runs.map((run, idx) => (
            <line
              key={idx}
              x1={fix(run.x1)}
              y1={run.y}
              x2={fix(run.x2)}
              y2={run.y}
              stroke={run.color}
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.82"
            />
          ))}
          {course.nodes.map((node, idx) => {
            const isLast = idx === course.nodes.length - 1;
            return (
              <circle
                key={idx}
                cx={fix(node.x)}
                cy={node.y}
                r={isLast ? 4.5 : 3.3}
                fill={node.color}
                stroke={isLast ? 'var(--air)' : 'none'}
                strokeWidth={isLast ? 1.5 : 0}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
}
