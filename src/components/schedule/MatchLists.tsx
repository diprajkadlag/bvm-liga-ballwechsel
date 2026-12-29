import { useMemo } from 'react';
import { count, dayLong, daysUntil, dayToIso, inDays } from '../../design/format';
import {
  formatGermanMonthYear,
  getBerlinDateKey,
  getBerlinMonthKey,
} from '../../domain/timezone';
import type { Team, Tie, Venue } from '../../types/domain';
import { TieListCard } from './TieListCard';
import { TieMatchCard } from './TieMatchCard';
import { useGrowingCount } from './useGrowingCount';

interface DayGroup {
  dateKey: string;
  ties: Tie[];
}

interface MonthGroup {
  key: string;
  label: string;
  ties: Tie[];
}

interface MatchCardsProps {
  ties: Tie[];
  listKey: string;
  teamsById: Map<string, Team>;
  venuesById: Map<string, Venue>;
  todayKey: string;
  now: Date;
  isArchivedSeason: boolean;
}

/** View "Karten": day groups in an open layout, growing smoothly in steps. */
export function MatchCards({
  ties,
  listKey,
  teamsById,
  venuesById,
  todayKey,
  now,
  isArchivedSeason,
}: MatchCardsProps) {
  const nowMs = now.getTime();
  // From 768 px on, two matches stand side by side (measured ~200 px / ~320 px)
  const drawnCount = useGrowingCount(
    ties.length,
    listKey,
    window.innerWidth >= 768 ? 200 : 320,
  );

  const dayGroups = useMemo<DayGroup[]>(() => {
    const groups: DayGroup[] = [];
    for (const tie of ties.slice(0, drawnCount)) {
      const dateKey = getBerlinDateKey(tie.scheduledAt);
      const last = groups[groups.length - 1];
      if (!last || last.dateKey !== dateKey) {
        groups.push({ dateKey, ties: [tie] });
      } else {
        last.ties.push(tie);
      }
    }
    return groups;
  }, [ties, drawnCount]);

  return (
    <div className="bw-sp-days">
      {dayGroups.map((group) => {
        const iso = dayToIso(group.dateKey);
        const isPast = group.dateKey < todayKey;
        const rel = !isArchivedSeason ? inDays(daysUntil(iso, now)) : null;
        return (
          <section key={group.dateKey}>
            <div className={`bw-sp-day-head ${isPast ? 'is-past' : ''}`}>
              <h2 className="bw-sp-day-title">{dayLong(iso)}</h2>
              <span className="bw-sp-day-meta">
                {rel ? `${rel}, ` : ''}
                {count(group.ties.length, 'Spiel', 'Spiele')}
              </span>
            </div>
            <div className="bw-sp-cards">
              {group.ties.map((tie) => (
                <TieMatchCard
                  key={tie.id}
                  tie={tie}
                  team={teamsById.get(tie.teamId)}
                  venue={venuesById.get(tie.venueId)}
                  nowMs={nowMs}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

interface MatchRowsProps {
  ties: Tie[];
  listKey: string;
  teamsById: Map<string, Team>;
  venuesById: Map<string, Venue>;
  nowMs: number;
  showTeamMark: boolean;
  onOpenComments: (tie: Tie) => void;
}

/** View "Liste": open rows on one vertical net line, growing smoothly in steps. */
export function MatchRows({
  ties,
  listKey,
  teamsById,
  venuesById,
  nowMs,
  showTeamMark,
  onOpenComments,
}: MatchRowsProps) {
  // Measured row height (~92 px desktop / ~108 px phone)
  const drawnCount = useGrowingCount(
    ties.length,
    listKey,
    window.innerWidth >= 768 ? 92 : 108,
  );

  const monthGroups = useMemo<MonthGroup[]>(() => {
    const groups: MonthGroup[] = [];
    for (const tie of ties.slice(0, drawnCount)) {
      const monthKey = getBerlinMonthKey(tie.scheduledAt);
      const last = groups[groups.length - 1];
      if (!last || last.key !== monthKey) {
        groups.push({
          key: monthKey,
          label: formatGermanMonthYear(tie.scheduledAt),
          ties: [tie],
        });
      } else {
        last.ties.push(tie);
      }
    }
    return groups;
  }, [ties, drawnCount]);

  return (
    <div>
      {monthGroups.map((group) => (
        <section key={group.key} className="bw-sp-list-group">
          <h2 className="bw-title mb-2">{group.label}</h2>
          <ul className="bw-rows bw-sp-rows">
            {group.ties.map((tie) => (
              <TieListCard
                key={tie.id}
                tie={tie}
                team={teamsById.get(tie.teamId)}
                venue={venuesById.get(tie.venueId)}
                nowMs={nowMs}
                showTeamMark={showTeamMark}
                onOpenComments={onOpenComments}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
