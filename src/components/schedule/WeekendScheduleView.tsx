import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, IconButton } from '../../design/Button';
import { ScrollRow } from '../../design/Choice';
import {
  clock,
  count,
  dayLong,
  dayNumeric,
  dayToIso,
  expandHallName,
  hallName,
  weekday,
} from '../../design/format';
import { LiveTag, nameClass } from '../../design/MatchCard';
import { describeTie, venueOf } from '../../design/matchView';
import { Score } from '../../design/Score';
import { Empty } from '../../design/States';
import { TeamMark } from '../../design/TeamMark';
import { getBerlinDateKey } from '../../domain/timezone';
import { groupTiesByWeekend, type WeekendGroup } from '../../domain/weekendGrouping';
import type { Hall, Team, Tie } from '../../types/domain';
import { useTodayKey } from '../live/useTodayKey';
import { TieNoteBadge } from './TieNoteBadge';

interface WeekendScheduleViewProps {
  ties: Tie[];
  teamsById: Map<string, Team>;
  venuesById: Map<string, Hall>;
  nowMs?: number;
}

const BERLIN_HM = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  hour: 'numeric',
  minute: 'numeric',
  hour12: false,
});

function berlinHourFloat(iso: string): number {
  const parts = BERLIN_HM.formatToParts(new Date(iso));
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '14') % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return h + m / 60;
}

function durationHours(team: Team | undefined): number {
  return team?.scoringFormat === 'nrw-6-21' ? 2 : 2.5;
}

function formatHourShort(hourFloat: number): string {
  const whole = Math.floor(hourFloat);
  const mins = Math.round((hourFloat - whole) * 60);
  return mins === 0 ? `${whole}` : `${whole}.${String(mins).padStart(2, '0')}`;
}

const MONTH_SHORT_FMT = new Intl.DateTimeFormat('de-DE', {
  month: 'short',
  timeZone: 'UTC',
});

function formatWeekendHeading(startKey: string, endKey: string): string {
  const [sy, sm, sd] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);
  const sDate = new Date(Date.UTC(sy ?? 2026, (sm ?? 1) - 1, sd ?? 1));
  const eDate = new Date(Date.UTC(ey ?? 2026, (em ?? 1) - 1, ed ?? 1));
  const sMon = MONTH_SHORT_FMT.format(sDate).replace(/\.$/, '');
  const eMon = MONTH_SHORT_FMT.format(eDate).replace(/\.$/, '');
  if (sy === ey && sm === em) {
    return `${sd}.–${ed}. ${eMon} ${ey}`;
  }
  return `${sd}. ${sMon} – ${ed}. ${eMon} ${ey}`;
}

function pickInitialWeekendKey(
  weekends: readonly WeekendGroup[],
  todayKey: string,
): string | null {
  if (weekends.length === 0) return null;
  const upcoming = weekends.find((w) => w.endDateKey >= todayKey);
  return (upcoming ?? weekends[weekends.length - 1])?.key ?? null;
}

/**
 * One weekend on one screen, laid out on a shared hourly time line so a
 * parent or player sees at a glance who plays where and when matches overlap.
 */
export function WeekendScheduleView({
  ties,
  teamsById,
  venuesById,
  nowMs = Date.now(),
}: WeekendScheduleViewProps) {
  const { withSeasonParam } = useLeagueData();
  const todayKey = useTodayKey();

  const weekends = useMemo(
    () => groupTiesByWeekend(ties, venuesById),
    [ties, venuesById],
  );

  const defaultKey = useMemo(
    () => pickInitialWeekendKey(weekends, todayKey),
    [weekends, todayKey],
  );
  const [chosenKey, setChosenKey] = useState<string | null>(null);

  const activeIndex = useMemo(() => {
    const target =
      chosenKey && weekends.some((w) => w.key === chosenKey)
        ? chosenKey
        : defaultKey;
    const idx = weekends.findIndex((w) => w.key === target);
    return idx >= 0 ? idx : 0;
  }, [chosenKey, defaultKey, weekends]);

  const weekend = weekends[activeIndex];

  const days = useMemo(() => {
    if (!weekend) return [];
    const map = new Map<string, Tie[]>();
    for (const tie of weekend.ties) {
      const dk = getBerlinDateKey(tie.scheduledAt);
      const list = map.get(dk);
      if (list) list.push(tie);
      else map.set(dk, [tie]);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, dayTies]) => ({
        dateKey,
        ties: [...dayTies].sort(
          (a, b) =>
            new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
        ),
      }));
  }, [weekend]);

  if (!weekend) {
    return (
      <Empty title="Keine Wochenenden gefunden">
        Wähle eine andere Mannschaft oder setze den Filter zurück.
      </Empty>
    );
  }

  return (
    <div>
      <div className="bw-sp-wk-nav">
        <div className="bw-sp-wk-step">
          <IconButton
            icon="left"
            label="Vorheriges Wochenende"
            disabled={activeIndex <= 0}
            onClick={() => {
              const prev = weekends[activeIndex - 1];
              if (prev) setChosenKey(prev.key);
            }}
          />
          <h2 className="bw-sp-wk-label">
            {formatWeekendHeading(weekend.startDateKey, weekend.endDateKey)}
          </h2>
          <IconButton
            icon="right"
            label="Nächstes Wochenende"
            disabled={activeIndex >= weekends.length - 1}
            onClick={() => {
              const next = weekends[activeIndex + 1];
              if (next) setChosenKey(next.key);
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="bw-small">
            {count(weekend.ties.length, 'Spiel', 'Spiele')}
          </span>
          {defaultKey && weekend.key !== defaultKey && (
            <Button onClick={() => setChosenKey(defaultKey)}>
              Nächstes Wochenende
            </Button>
          )}
        </div>
      </div>

      {weekends.length > 1 && (
        <div className="bw-sp-wk-strip">
          <ScrollRow
            role="group"
            aria-label="Wochenende wählen"
            active={weekend.key}
            className="bw-tabs bw-days"
          >
            {weekends.map((w) => {
              const firstTie = w.ties[0];
              const isSelected = w.key === weekend.key;
              return (
                <button
                  key={w.key}
                  type="button"
                  className="bw-tab bw-day"
                  aria-pressed={isSelected}
                  aria-label={`${w.label}, ${count(w.ties.length, 'Spiel', 'Spiele')}`}
                  onClick={() => setChosenKey(w.key)}
                >
                  <span className="bw-day-name">
                    {firstTie ? weekday(firstTie.scheduledAt) : 'Fr'}
                  </span>
                  <span>
                    {dayNumeric(dayToIso(firstTie ? getBerlinDateKey(firstTie.scheduledAt) : w.startDateKey))}
                  </span>
                </button>
              );
            })}
          </ScrollRow>
        </div>
      )}

      {weekend.homeHallClusters.length > 0 && (
        <div className="bw-sp-wk-cluster">
          {weekend.homeHallClusters.map((cluster) => {
            const hall = venuesById.get(cluster.venueId);
            return (
              <div
                key={`${cluster.dateKey}-${cluster.venueId}`}
                className="not-first:mt-3"
              >
                <p className="font-semibold">
                  Heimspieltag in{' '}
                  {hall ? hallName(hall) : expandHallName(cluster.venueName)},{' '}
                  {dayLong(dayToIso(cluster.dateKey))}
                </p>
                <div className="bw-sp-wk-cluster-links">
                  {cluster.ties.map((ct) => {
                    const tMeta = teamsById.get(ct.teamId);
                    return (
                      <Link
                        key={ct.id}
                        to={withSeasonParam(`/match/${ct.id}`)}
                        className="bw-chip"
                      >
                        <span>{clock(ct.scheduledAt)}</span>
                        <strong>{tMeta?.shortName ?? ct.homeTeamName}</strong>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="bw-sp-wk-days">
        {days.map(({ dateKey, ties: dayTies }) => (
          <DayTimeline
            key={dateKey}
            dateKey={dateKey}
            ties={dayTies}
            teamsById={teamsById}
            venuesById={venuesById}
            nowMs={nowMs}
          />
        ))}
      </div>
    </div>
  );
}

function DayTimeline({
  dateKey,
  ties,
  teamsById,
  venuesById,
  nowMs,
}: {
  dateKey: string;
  ties: readonly Tie[];
  teamsById: Map<string, Team>;
  venuesById: Map<string, Hall>;
  nowMs: number;
}) {
  const { withSeasonParam } = useLeagueData();

  const entries = useMemo(() => {
    return ties.map((tie) => {
      const team = teamsById.get(tie.teamId);
      const venue = venueOf(tie, venuesById);
      const start = berlinHourFloat(tie.scheduledAt);
      const end = start + durationHours(team);
      const view = describeTie(tie, team, nowMs);
      return { tie, team, venue, start, end, view };
    });
  }, [ties, teamsById, venuesById, nowMs]);

  const minHour = Math.max(
    8,
    Math.floor(Math.min(...entries.map((e) => e.start))),
  );
  const rawMax = Math.ceil(Math.max(...entries.map((e) => e.end)));
  const baseSpan = Math.max(4, rawMax - minHour);
  const step = baseSpan > 5 ? 2 : 1;
  // Align maxHour to a full step multiple so ticks are always evenly spaced
  const alignedMax = minHour + Math.ceil(baseSpan / step) * step;
  const maxHour = Math.min(24, alignedMax);
  const span = Math.max(1, maxHour - minHour);

  const ticks: number[] = [];
  for (let h = minHour; h <= maxHour; h += step) {
    ticks.push(h);
  }

  return (
    <section>
      <div className="bw-sp-day-head">
        <h3 className="bw-sp-day-title">{dayLong(dayToIso(dateKey))}</h3>
        <span className="bw-sp-day-meta">
          {count(ties.length, 'Spiel', 'Spiele')}
        </span>
      </div>

      <div className="bw-sp-tl-desktop-head">
        <span className="bw-small hidden lg:block">
          Mannschaft und Spielort
        </span>
        <div className="bw-sp-tl-ruler" aria-hidden="true">
          {ticks.map((hour, index) => {
            const pct = ((hour - minHour) / span) * 100;
            const cls =
              index === 0
                ? 'is-first'
                : index === ticks.length - 1
                  ? 'is-last'
                  : '';
            return (
              <span
                key={hour}
                className={`bw-sp-tl-tick ${cls}`}
                style={{ left: `${pct}%` }}
              >
                {index === ticks.length - 1 ? `${hour}\u00a0Uhr` : `${hour}`}
              </span>
            );
          })}
        </div>
      </div>

      <div className="bw-sp-tl-lanes">
        {entries.map((entry) => {
          const { tie, team, venue, start, end, view } = entry;
          const leftPct = ((start - minHour) / span) * 100;
          const widthPct = Math.max(10, ((end - start) / span) * 100);

          const otherHallOverlaps =
            tie.status === 'cancelled'
              ? []
              : entries.filter(
                  (other) =>
                    other.tie.id !== tie.id &&
                    other.tie.status !== 'cancelled' &&
                    other.tie.venueId !== tie.venueId &&
                    entry.start < other.end &&
                    other.start < entry.end,
                );

          const barClass =
            view.state === 'win'
              ? 'is-win'
              : view.state === 'loss'
                ? 'is-loss'
                : view.state === 'draw'
                  ? 'is-draw'
                  : view.state === 'live'
                    ? 'is-live'
                    : view.state === 'cancelled'
                      ? 'is-cancelled'
                      : 'is-coming';

          const kind = view.isPlayed
            ? 'played'
            : view.state === 'cancelled'
              ? 'cancelled'
              : 'upcoming';

          const placeText = venue
            ? tie.isHome
              ? `Heim, ${hallName(venue)}`
              : `${hallName(venue)}, ${venue.city}`
            : tie.isHome
              ? 'Heim'
              : 'Auswärts';

          return (
            <Link
              key={tie.id}
              to={withSeasonParam(`/match/${tie.id}`)}
              className="bw-sp-tl-item"
              data-kind={kind}
              data-state={view.state}
              data-bvm-win={
                view.isPlayed
                  ? view.state === 'win'
                    ? 'true'
                    : view.state === 'loss'
                      ? 'false'
                      : 'draw'
                  : undefined
              }
              aria-label={view.sentence}
            >
              <div>
                <div className="bw-sp-tl-info">
                  <TeamMark
                    team={team}
                    isOff={view.state === 'cancelled'}
                  />
                  <span className="min-w-0">
                    <span
                      className={`bw-sp-tl-title ${nameClass(view.opponentName)}`}
                    >
                      <span className="bw-at">
                        {tie.isHome ? 'gegen' : 'bei'}
                      </span>{' '}
                      {view.opponentName}
                    </span>
                    <span className="bw-sp-tl-sub">
                      {view.state === 'live' && (
                        <>
                          <LiveTag />{' '}
                        </>
                      )}
                      {clock(tie.scheduledAt)}, {placeText}
                    </span>
                  </span>
                  <span className="bw-sp-tl-right">
                    {view.score ? (
                      <Score
                        home={view.score[0]}
                        guest={view.score[1]}
                        size="m"
                      />
                    ) : view.state === 'open' || view.state === 'missing' ? (
                      <>
                        <span
                          className="bw-score bw-score-m"
                          aria-label="Noch kein Ergebnis"
                        >
                          <span>–</span>
                          <span className="bw-score-sign"> : </span>
                          <span>–</span>
                        </span>
                        <span className="bw-row-word block">Offen</span>
                      </>
                    ) : (
                      <span className="bw-row-word">
                        {view.state === 'cancelled'
                          ? 'Abgesagt'
                          : view.state === 'postponed'
                            ? 'Verlegt'
                            : view.state === 'begun'
                              ? 'Offen'
                              : clock(tie.scheduledAt)}
                      </span>
                    )}
                    <span className="mt-0.5 block">
                      <TieNoteBadge tie={tie} />
                    </span>
                  </span>
                </div>

                {otherHallOverlaps.length > 0 && (
                  <p className="bw-sp-tl-overlap">
                    Zeitgleich woanders:{' '}
                    {otherHallOverlaps
                      .slice(0, 3)
                      .map((o) => o.team?.shortName ?? o.view.ownName)
                      .join(', ')}
                    {otherHallOverlaps.length > 3
                      ? ` und ${otherHallOverlaps.length - 3} weitere`
                      : ''}
                  </p>
                )}
              </div>

              <div className="bw-sp-tl-track" aria-hidden="true">
                {ticks.slice(1, -1).map((hour) => (
                  <span
                    key={hour}
                    className="bw-sp-tl-gridline"
                    style={{ left: `${((hour - minHour) / span) * 100}%` }}
                  />
                ))}
                <div
                  className={`bw-sp-tl-bar ${barClass}`}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                >
                  {widthPct >= 20 && (
                    <span>
                      {formatHourShort(start)}–{formatHourShort(end)}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
