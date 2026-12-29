import { useMemo, useState } from 'react';
import { Button, IconButton } from '../../design/Button';
import { count, dayLong, dayToIso } from '../../design/format';
import { describeTie } from '../../design/matchView';
import { Empty } from '../../design/States';
import {
  buildMonthGrid,
  findNextMatchDateKey,
  formatGermanMonthLabel,
  groupTiesByBerlinDate,
  pickInitialCalendarMonth,
  shiftYearMonth,
  type CalendarCell,
} from '../../domain/calendarGrid';
import type { Team, Tie, Venue } from '../../types/domain';
import { useTodayKey } from '../live/useTodayKey';
import { TieMatchCard } from './TieMatchCard';

interface CalendarScheduleViewProps {
  ties: Tie[];
  teamsById: Map<string, Team>;
  venuesById: Map<string, Venue>;
  seasonId: string;
  /** Changes with each filter, but not with new results */
  listKey: string;
  nowMs?: number;
}

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;

type DayMarkKind = 'win' | 'loss' | 'draw' | 'live' | 'coming' | 'open' | 'cancelled';

function markKindOf(
  tie: Tie,
  team: Team | undefined,
  nowMs: number,
): DayMarkKind {
  const { state } = describeTie(tie, team, nowMs);
  if (state === 'win' || state === 'loss' || state === 'draw' || state === 'live') {
    return state;
  }
  if (state === 'cancelled') return 'cancelled';
  if (state === 'open' || state === 'missing') return 'open';
  return 'coming';
}

function getIsoWeekNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  const dayNum = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4));
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);
  return 1 + Math.round((dt.getTime() - firstThursday.getTime()) / (7 * 86400_000));
}

/**
 * Month calendar where every week is a horizontal net line. Match days carry
 * marks directly on the net cord (above = win, below = loss, ring = coming)
 * and show how many matches take place. Tapping a day lists its matches below.
 */
export function CalendarScheduleView({
  ties,
  teamsById,
  venuesById,
  seasonId,
  listKey,
  nowMs = Date.now(),
}: CalendarScheduleViewProps) {
  const nowIso = useMemo(() => new Date(nowMs).toISOString(), [nowMs]);
  const todayKey = useTodayKey();

  const tiesByDate = useMemo(() => groupTiesByBerlinDate(ties), [ties]);

  const [prevScope, setPrevScope] = useState({ seasonId, listKey });
  const [viewMonth, setViewMonthState] = useState(() =>
    pickInitialCalendarMonth(ties, nowIso),
  );
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  if (prevScope.seasonId !== seasonId) {
    setPrevScope({ seasonId, listKey });
    setViewMonthState(pickInitialCalendarMonth(ties, nowIso));
    setSelectedDateKey(null);
  } else if (prevScope.listKey !== listKey) {
    // A filter can leave the month without a match, and then the page looks empty
    setPrevScope({ seasonId, listKey });
    const currentPrefix = `${viewMonth.year}-${String(viewMonth.month).padStart(2, '0')}-`;
    const hasMatches = Array.from(tiesByDate.keys()).some((k) =>
      k.startsWith(currentPrefix),
    );
    if (!hasMatches) {
      setViewMonthState(pickInitialCalendarMonth(ties, nowIso));
      setSelectedDateKey(null);
    }
  }

  const setViewMonth = (
    updater:
      | { year: number; month: number }
      | ((prev: { year: number; month: number }) => { year: number; month: number }),
    nextSelected: string | null = null,
  ) => {
    setViewMonthState((prev) =>
      typeof updater === 'function' ? updater(prev) : updater,
    );
    setSelectedDateKey(nextSelected);
  };

  const [weekOnly, setWeekOnly] = useState(false);

  const allCells = useMemo(
    () => buildMonthGrid(viewMonth.year, viewMonth.month),
    [viewMonth],
  );
  const monthPrefix = `${viewMonth.year}-${String(viewMonth.month).padStart(2, '0')}-`;

  const monthMatchDates = useMemo(
    () =>
      Array.from(tiesByDate.keys())
        .filter((k) => k.startsWith(monthPrefix))
        .sort(),
    [tiesByDate, monthPrefix],
  );

  const nextMatchDateKey = useMemo(
    () => findNextMatchDateKey(ties, nowIso),
    [ties, nowIso],
  );

  const activeDateKey = useMemo(() => {
    if (selectedDateKey && selectedDateKey.startsWith(monthPrefix)) {
      return selectedDateKey;
    }
    if (nextMatchDateKey?.startsWith(monthPrefix)) {
      return nextMatchDateKey;
    }
    return monthMatchDates[0] ?? null;
  }, [selectedDateKey, monthPrefix, monthMatchDates, nextMatchDateKey]);

  const visibleCells = useMemo(() => {
    if (!weekOnly) return allCells;
    const anchorKey =
      activeDateKey ?? allCells.find((c) => c.inCurrentMonth)?.dateKey;
    const idx = anchorKey
      ? allCells.findIndex((c) => c.dateKey === anchorKey)
      : 0;
    const weekStart = Math.max(0, Math.floor((idx >= 0 ? idx : 0) / 7) * 7);
    return allCells.slice(weekStart, weekStart + 7);
  }, [weekOnly, allCells, activeDateKey]);

  const weeks = useMemo(() => {
    const out: CalendarCell[][] = [];
    for (let i = 0; i < visibleCells.length; i += 7) {
      out.push(visibleCells.slice(i, i + 7));
    }
    return out;
  }, [visibleCells]);

  const activeKw = visibleCells[0]
    ? getIsoWeekNumber(visibleCells[0].dateKey)
    : null;
  const activeDayTies = useMemo(
    () => (activeDateKey ? tiesByDate.get(activeDateKey) ?? [] : []),
    [activeDateKey, tiesByDate],
  );

  const handleJumpNext = () => {
    setViewMonth(pickInitialCalendarMonth(ties, nowIso), nextMatchDateKey);
  };

  return (
    <div>
      <div className="bw-sp-cal-head">
        <div className="bw-sp-cal-nav">
          <IconButton
            icon="left"
            label="Vorheriger Monat"
            onClick={() =>
              setViewMonth((m) => shiftYearMonth(m.year, m.month, -1), null)
            }
          />
          <h2 className="bw-sp-cal-month">
            {formatGermanMonthLabel(viewMonth.year, viewMonth.month)}
          </h2>
          <IconButton
            icon="right"
            label="Nächster Monat"
            onClick={() =>
              setViewMonth((m) => shiftYearMonth(m.year, m.month, 1), null)
            }
          />
        </div>

        <div className="bw-sp-cal-actions">
          {nextMatchDateKey && (
            <Button onClick={handleJumpNext}>Nächster Spieltag</Button>
          )}
          <Button
            kind="quiet"
            aria-pressed={weekOnly}
            onClick={() => setWeekOnly((prev) => !prev)}
          >
            {weekOnly
              ? `Ganzer Monat${activeKw ? ` (KW ${activeKw})` : ''}`
              : 'Nur Woche'}
          </Button>
        </div>
      </div>

      <div className="bw-sp-cal-grid">
        <div className="bw-sp-cal-weekdays" aria-hidden="true">
          {WEEKDAYS.map((wd) => (
            <div key={wd}>{wd}</div>
          ))}
        </div>

        <div className="bw-sp-cal-weeks">
          {weeks.map((week) => (
            <div key={week[0]?.dateKey} className="bw-sp-cal-week">
              {week.map((cell) => {
                const dayTies = tiesByDate.get(cell.dateKey) ?? [];
                const isSelected = activeDateKey === cell.dateKey;
                const isToday = todayKey === cell.dateKey;
                const marks = dayTies.map((t) =>
                  markKindOf(t, teamsById.get(t.teamId), nowMs),
                );
                const label = `${cell.dayOfMonth}. ${formatGermanMonthLabel(cell.year, cell.month)}${
                  dayTies.length > 0
                    ? `, ${count(dayTies.length, 'Spiel', 'Spiele')}`
                    : ''
                }`;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    aria-label={label}
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (!cell.inCurrentMonth) {
                        setViewMonth(
                          { year: cell.year, month: cell.month },
                          cell.dateKey,
                        );
                      } else {
                        setViewMonth(viewMonth, cell.dateKey);
                      }
                    }}
                    className={`bw-sp-cal-day ${
                      cell.inCurrentMonth ? '' : 'is-out'
                    } ${isToday ? 'is-today' : ''} ${
                      dayTies.length > 0 ? 'has-ties' : ''
                    }`}
                  >
                    <span className="bw-sp-cal-num">{cell.dayOfMonth}</span>
                    {marks.length > 0 && (
                      <>
                        <DayNetMarks marks={marks} />
                        <span className="bw-sp-cal-count" aria-hidden="true">
                          {marks.length}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <p className="bw-sp-cal-legend" aria-hidden="true">
        <span className="bw-sp-cal-key">
          <span className="bw-sp-dot is-win" />
          Sieg (oben)
        </span>
        <span className="bw-sp-cal-key">
          <span className="bw-sp-dot is-loss" />
          Niederlage (unten)
        </span>
        <span className="bw-sp-cal-key">
          <span className="bw-sp-dot is-draw" />
          Remis
        </span>
        <span className="bw-sp-cal-key">
          <span className="bw-sp-dot is-coming" />
          Anstehend
        </span>
        <span className="bw-sp-cal-key">
          <span className="bw-sp-dot is-live" />
          Live
        </span>
      </p>

      <section className="bw-sp-cal-selected" aria-live="polite">
        <div className="bw-sp-day-head">
          <h3 className="bw-sp-day-title">
            {activeDateKey
              ? dayLong(dayToIso(activeDateKey))
              : 'Ausgewählter Tag'}
          </h3>
          {activeDayTies.length > 0 && (
            <span className="bw-sp-day-meta">
              {count(activeDayTies.length, 'Spiel', 'Spiele')}
            </span>
          )}
        </div>

        {activeDayTies.length === 0 ? (
          <Empty title="Kein Spiel an diesem Tag">
            Tippe oben auf einen markierten Tag auf der Netzlinie, um seine
            Spiele zu sehen.
          </Empty>
        ) : (
          <div className="bw-sp-cards">
            {activeDayTies.map((tie) => (
              <TieMatchCard
                key={tie.id}
                tie={tie}
                team={teamsById.get(tie.teamId)}
                venue={venuesById.get(tie.venueId)}
                nowMs={nowMs}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * Compact net-line mark for a match day (<= 5 SVG nodes per day).
 * Wins rise above the net cord (y = 13), losses drop below, draws & live sit
 * on the cord, upcoming matches show hollow rings.
 */
function DayNetMarks({ marks }: { marks: readonly DayMarkKind[] }) {
  // Up to 5 proportional marks on the net cord so both count and outcomes read cleanly
  const shown: DayMarkKind[] =
    marks.length <= 5 ? [...marks] : sampleMarks(marks, 5);

  const countMarks = shown.length;
  const step = countMarks > 1 ? Math.min(8, 34 / (countMarks - 1)) : 0;
  const startX = 22 - ((countMarks - 1) * step) / 2;

  let winStems = '';
  let lossStems = '';
  let winDots = '';
  let lossDots = '';
  let cordDots = '';
  let liveDots = '';
  const rings: number[] = [];
  let crosses = '';

  shown.forEach((kind, index) => {
    const x = Math.round((startX + index * step) * 10) / 10;
    switch (kind) {
      case 'win':
        winStems += `M${x} 13V4.5`;
        winDots += `M${x} 4.5h.01`;
        break;
      case 'loss':
        lossStems += `M${x} 13V21.5`;
        lossDots += `M${x} 21.5h.01`;
        break;
      case 'draw':
        cordDots += `M${x} 13h.01`;
        break;
      case 'live':
        liveDots += `M${x} 13h.01`;
        break;
      case 'coming':
        rings.push(x);
        break;
      case 'open':
        cordDots += `M${x} 13h.01`;
        break;
      case 'cancelled':
        crosses += `M${x - 2.2} 10.8l4.4 4.4M${x + 2.2} 10.8l-4.4 4.4`;
        break;
    }
  });

  return (
    <svg
      viewBox="0 0 44 26"
      className="bw-sp-cal-mark"
      aria-hidden="true"
      focusable="false"
    >
      {winStems && (
        <path d={winStems} stroke="var(--bvm)" strokeWidth="1.6" strokeLinecap="round" />
      )}
      {winDots && (
        <path d={winDots} stroke="var(--bvm)" strokeWidth="5.4" strokeLinecap="round" />
      )}
      {lossStems && (
        <path d={lossStems} stroke="var(--opponent)" strokeWidth="1.6" strokeLinecap="round" />
      )}
      {lossDots && (
        <path d={lossDots} stroke="var(--opponent)" strokeWidth="5.4" strokeLinecap="round" />
      )}
      {cordDots && (
        <path d={cordDots} stroke="var(--ink)" strokeWidth="5.4" strokeLinecap="round" />
      )}
      {liveDots && (
        <path d={liveDots} stroke="var(--live)" strokeWidth="6.4" strokeLinecap="round" />
      )}
      {rings.map((x) => (
        <circle
          key={x}
          cx={x}
          cy={13}
          r={3}
          className="bw-sp-cal-ring"
          stroke="var(--ink)"
          strokeWidth="1.7"
        />
      ))}
      {crosses && (
        <path d={crosses} stroke="var(--ink-soft)" strokeWidth="1.5" strokeLinecap="round" />
      )}
    </svg>
  );
}

function sampleMarks(marks: readonly DayMarkKind[], max: number): DayMarkKind[] {
  const order: readonly DayMarkKind[] = [
    'live',
    'win',
    'draw',
    'loss',
    'coming',
    'open',
    'cancelled',
  ];
  const counts = order
    .map((kind) => ({
      kind,
      n: marks.filter((m) => m === kind).length,
    }))
    .filter((entry) => entry.n > 0);
  const alloc = counts.map((entry) => ({ kind: entry.kind, slots: 1, n: entry.n }));
  let used = alloc.length;
  while (used > max) {
    alloc.pop();
    used--;
  }
  while (used < max) {
    let bestIdx = -1;
    let bestGap = 0;
    for (let i = 0; i < alloc.length; i++) {
      const a = alloc[i]!;
      const ideal = (a.n / marks.length) * max;
      const gap = ideal - a.slots;
      if (a.slots < a.n && gap > bestGap) {
        bestGap = gap;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    alloc[bestIdx]!.slots++;
    used++;
  }
  const out: DayMarkKind[] = [];
  for (const a of alloc) {
    for (let i = 0; i < a.slots; i++) out.push(a.kind);
  }
  return out;
}
