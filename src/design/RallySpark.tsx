import { useMemo } from 'react';
import type { FlightSpec, Tone } from './matchView';
import { buildLane, lanePath, laneX, netHeight, SPARK } from './rallyPath';

interface RallySparkProps {
  flights: readonly FlightSpec[];
  /** Text for screen readers. Without it the drawing is hidden from them. */
  label?: string;
  className?: string;
}

const LANE = 9;
const HEIGHT = 46;
const GROUND = 26;
const TONES: readonly Tone[] = ['bvm', 'opponent', 'neutral'];
const COLOR: Record<Tone, string> = {
  bvm: 'var(--bvm)',
  opponent: 'var(--opponent)',
  neutral: 'var(--ink)',
};

/**
 * The season of a team in the height of one line. It has the same rules as the
 * big rally. All flights of one colour are one path, so a list of 15 teams
 * stays light.
 */
export function RallySpark({ flights, label, className = '' }: RallySparkProps) {
  const drawing = useMemo(() => {
    const lines: Record<Tone, string> = { bvm: '', opponent: '', neutral: '' };
    const dots: Record<Tone, string> = { bvm: '', opponent: '', neutral: '' };
    let coming = '';
    flights.forEach((flight, index) => {
      const lane = buildLane(flight, SPARK);
      const x = index * LANE;
      if (lane.solid.length > 0) {
        lines[lane.tone] += lanePath(lane.solid, LANE, x, GROUND);
      }
      if (lane.mark && lane.mark.kind !== 'cross') {
        const dot = `M${(x + laneX(lane.mark.u, LANE)).toFixed(1)} ${(GROUND + lane.mark.y).toFixed(1)}h.01`;
        if (flight.kind === 'coming') coming += dot;
        else dots[lane.tone] += dot;
      }
    });
    return { lines, dots, coming };
  }, [flights]);

  const width = Math.max(1, flights.length) * LANE;
  const cord = GROUND - netHeight(SPARK);
  return (
    <svg
      viewBox={`0 0 ${width} ${HEIGHT}`}
      width={width}
      height={HEIGHT}
      className={`bw-spark ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <path d={`M0 ${cord}H${width}`} stroke="var(--ink)" strokeWidth="1.5" />
      {TONES.map(
        (tone) =>
          drawing.lines[tone] && (
            <path
              key={tone}
              d={drawing.lines[tone]}
              fill="none"
              stroke={COLOR[tone]}
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ),
      )}
      {TONES.map(
        (tone) =>
          drawing.dots[tone] && (
            <path
              key={tone}
              d={drawing.dots[tone]}
              stroke={COLOR[tone]}
              strokeWidth="3.6"
              strokeLinecap="round"
            />
          ),
      )}
      {drawing.coming && (
        <path
          d={drawing.coming}
          stroke="var(--ink-soft)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
