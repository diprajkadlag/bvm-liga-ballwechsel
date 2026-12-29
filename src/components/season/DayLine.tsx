import { useRef } from 'react';
import { IconButton } from '../../design/Button';
import { ScrollRow } from '../../design/Choice';
import { count, dayNumeric, dayToIso, weekday } from '../../design/format';
import { Icon } from '../../design/Icon';
import { prefersReducedMotion } from '../../design/motion';
import type { LiveDateEntry } from '../../domain/liveDateStrip';

interface DayLineProps {
  days: readonly LiveDateEntry[];
  /** Chosen day as YYYY-MM-DD. */
  value: string;
  onChange: (dateKey: string) => void;
}

/**
 * All match days of the season on the net cord, today included. A finger
 * scrolls the line. With a mouse, two buttons do it.
 */
export function DayLine({ days, value, onChange }: DayLineProps) {
  const frame = useRef<HTMLDivElement>(null);
  const scroll = (direction: 1 | -1) => {
    const line = frame.current?.querySelector('.bw-days');
    line?.scrollBy({
      left: direction * line.clientWidth * 0.8,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  };
  return (
    <div ref={frame} className="bw-dayline">
      <IconButton icon="left" label="Frühere Spieltage" onClick={() => scroll(-1)} />
      <ScrollRow
        role="group"
        aria-label="Spieltage nach Datum"
        active={value}
        className="bw-tabs bw-days"
      >
        {days.map((day) => {
          const iso = dayToIso(day.dateKey);
          return (
            <button
              key={day.dateKey}
              type="button"
              className="bw-tab bw-day"
              aria-pressed={day.dateKey === value}
              aria-label={dayLabel(day)}
              onClick={() => onChange(day.dateKey)}
            >
              <span className="bw-day-name">
                {day.isToday ? 'Heute' : weekday(iso)}
                {day.hasMyTeam && <Icon name="star" size={13} isFilled />}
                {day.hasLive && <span className="bw-day-live" />}
              </span>
              <span>{dayNumeric(iso)}</span>
            </button>
          );
        })}
      </ScrollRow>
      <IconButton icon="right" label="Spätere Spieltage" onClick={() => scroll(1)} />
    </div>
  );
}

function dayLabel(day: LiveDateEntry): string {
  return [
    day.isToday ? 'Heute' : null,
    day.fullLabel,
    day.tieCount === 0 ? 'kein Spiel' : count(day.tieCount, 'Spiel', 'Spiele'),
    day.hasLive ? 'live' : null,
    day.hasMyTeam ? 'mit meinem Team' : null,
  ]
    .filter(Boolean)
    .join(', ');
}
