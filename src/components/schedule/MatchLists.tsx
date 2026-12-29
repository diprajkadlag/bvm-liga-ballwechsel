import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigationType } from 'react-router-dom';
import { count, dayLong, daysUntil, dayToIso, inDays } from '../../design/format';
import {
  formatGermanMonthYear,
  getBerlinDateKey,
  getBerlinMonthKey,
} from '../../domain/timezone';
import type { Team, Tie, Venue } from '../../types/domain';
import type { StatusFilter } from './ScheduleFilters';
import { TieListCard } from './TieListCard';
import { TieMatchCard } from './TieMatchCard';
import { useGrowingCount } from './useGrowingCount';

const EARLIER_STORAGE_KEY = 'bvm_ballw_sp_earlier_v1';

function readExpandedKeys(): Record<string, true> {
  try {
    return JSON.parse(
      sessionStorage.getItem(EARLIER_STORAGE_KEY) ?? '{}',
    ) as Record<string, true>;
  } catch {
    return {};
  }
}

const expandedKeys = readExpandedKeys();

function rememberExpanded(storageId: string) {
  expandedKeys[storageId] = true;
  try {
    sessionStorage.setItem(EARLIER_STORAGE_KEY, JSON.stringify(expandedKeys));
  } catch {
    // Ignore storage failures
  }
}

interface EarlierSplit {
  earlierTies: Tie[];
  upcomingTies: Tie[];
  showEarlier: boolean;
  revealEarlier: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
}

/**
 * Starts "Alle" in an active season at today or the next matchday, with one
 * button above it to open earlier matches without jumping on the screen.
 * Restores the open state after "Back" and expands everything for printing.
 */
function useEarlierMatches(
  ties: Tie[],
  listKey: string,
  {
    selectedStatus,
    isArchivedSeason,
    todayKey,
    targetDate,
  }: {
    selectedStatus: StatusFilter;
    isArchivedSeason: boolean;
    todayKey: string;
    targetDate: string | null;
  },
): EarlierSplit {
  const { key: locationKey } = useLocation();
  const isBack = useNavigationType() === 'POP';
  const anchorRef = useRef<HTMLElement | null>(null);
  const storageId = `${locationKey}|${listKey}`;

  const splitIndex = useMemo(() => {
    if (selectedStatus !== 'all' || isArchivedSeason) return 0;
    const idx = ties.findIndex(
      (tie) => getBerlinDateKey(tie.scheduledAt) >= todayKey,
    );
    return idx > 0 ? idx : 0;
  }, [ties, selectedStatus, isArchivedSeason, todayKey]);

  const earlierTies = useMemo(
    () => (splitIndex > 0 ? ties.slice(0, splitIndex) : []),
    [ties, splitIndex],
  );
  const upcomingTies = useMemo(
    () => (splitIndex > 0 ? ties.slice(splitIndex) : ties),
    [ties, splitIndex],
  );

  const wantsEarlierByDate = Boolean(
    targetDate &&
      earlierTies.some((t) => getBerlinDateKey(t.scheduledAt) === targetDate),
  );

  const [expandedFor, setExpandedFor] = useState<string | null>(() =>
    isBack && expandedKeys[storageId] ? listKey : null,
  );

  const showEarlier =
    earlierTies.length === 0 ||
    wantsEarlierByDate ||
    expandedFor === listKey ||
    (isBack && Boolean(expandedKeys[storageId]));

  // Printing always shows every match of the list
  useEffect(() => {
    if (showEarlier) return undefined;
    const onPrint = () => flushSync(() => setExpandedFor(listKey));
    window.addEventListener('beforeprint', onPrint);
    return () => window.removeEventListener('beforeprint', onPrint);
  }, [showEarlier, listKey]);

  // If the address asks for a specific date, scroll it into view
  useEffect(() => {
    if (!targetDate) return;
    const el = document.querySelector<HTMLElement>(
      `[data-schedule-date="${CSS.escape(targetDate)}"]`,
    );
    el?.scrollIntoView({ behavior: 'instant', block: 'start' });
  }, [targetDate, listKey]);

  const revealEarlier = () => {
    const beforeTop = anchorRef.current?.getBoundingClientRect().top ?? null;
    rememberExpanded(storageId);
    flushSync(() => setExpandedFor(listKey));
    const afterTop = anchorRef.current?.getBoundingClientRect().top ?? null;
    if (beforeTop !== null && afterTop !== null && afterTop !== beforeTop) {
      window.scrollBy({ top: afterTop - beforeTop, behavior: 'instant' });
    }
  };

  return { earlierTies, upcomingTies, showEarlier, revealEarlier, anchorRef };
}

interface DayGroup {
  dateKey: string;
  ties: Tie[];
}

interface MonthGroup {
  key: string;
  label: string;
  ties: Tie[];
}

function groupByDay(list: readonly Tie[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const tie of list) {
    const dateKey = getBerlinDateKey(tie.scheduledAt);
    const last = groups[groups.length - 1];
    if (!last || last.dateKey !== dateKey) {
      groups.push({ dateKey, ties: [tie] });
    } else {
      last.ties.push(tie);
    }
  }
  return groups;
}

interface MatchCardsProps {
  ties: Tie[];
  listKey: string;
  teamsById: Map<string, Team>;
  venuesById: Map<string, Venue>;
  todayKey: string;
  now: Date;
  isArchivedSeason: boolean;
  selectedStatus: StatusFilter;
  targetDate: string | null;
}

/** View "Karten": day groups in an open layout, starting at today or next matchday. */
export function MatchCards({
  ties,
  listKey,
  teamsById,
  venuesById,
  todayKey,
  now,
  isArchivedSeason,
  selectedStatus,
  targetDate,
}: MatchCardsProps) {
  const nowMs = now.getTime();
  const { earlierTies, upcomingTies, showEarlier, revealEarlier, anchorRef } =
    useEarlierMatches(ties, listKey, {
      selectedStatus,
      isArchivedSeason,
      todayKey,
      targetDate,
    });

  const targetUpcomingIdx = useMemo(() => {
    if (!targetDate) return -1;
    return upcomingTies.findIndex(
      (t) => getBerlinDateKey(t.scheduledAt) === targetDate,
    );
  }, [targetDate, upcomingTies]);

  // Measured height of one card (~150 px two-col desktop / ~210 px phone)
  const {
    count: drawnUpcoming,
    hasMore,
    loadMore,
    sentinelRef,
  } = useGrowingCount(
    upcomingTies.length,
    listKey,
    window.innerWidth >= 768 ? 150 : 210,
    {
      initial: 18,
      step: 18,
      minCount: targetUpcomingIdx >= 0 ? targetUpcomingIdx + 6 : 0,
    },
  );

  const visibleTies = useMemo(
    () =>
      showEarlier
        ? [...earlierTies, ...upcomingTies.slice(0, drawnUpcoming)]
        : upcomingTies.slice(0, drawnUpcoming),
    [showEarlier, earlierTies, upcomingTies, drawnUpcoming],
  );

  const dayGroups = useMemo(() => groupByDay(visibleTies), [visibleTies]);
  const firstUpcomingDate = upcomingTies[0]
    ? getBerlinDateKey(upcomingTies[0].scheduledAt)
    : null;

  return (
    <div>
      {!showEarlier && earlierTies.length > 0 && (
        <div className="bw-sp-window-row">
          <button
            type="button"
            className="bw-sp-window-btn"
            onClick={revealEarlier}
          >
            Frühere Spiele ({earlierTies.length})
          </button>
        </div>
      )}

      <div className="bw-sp-days">
        {dayGroups.map((group) => {
          const iso = dayToIso(group.dateKey);
          const isPast = group.dateKey < todayKey;
          const rel = !isArchivedSeason ? inDays(daysUntil(iso, now)) : null;
          const isAnchor = group.dateKey === firstUpcomingDate;
          return (
            <section
              key={group.dateKey}
              ref={isAnchor ? anchorRef : undefined}
              data-schedule-date={group.dateKey}
            >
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

      {hasMore && (
        <div ref={sentinelRef} className="bw-sp-window-row mt-6">
          <button
            type="button"
            className="bw-sp-window-btn"
            onClick={loadMore}
          >
            Weitere Spiele anzeigen ({upcomingTies.length - drawnUpcoming})
          </button>
        </div>
      )}
    </div>
  );
}

interface MatchRowsProps {
  ties: Tie[];
  listKey: string;
  teamsById: Map<string, Team>;
  venuesById: Map<string, Venue>;
  todayKey: string;
  nowMs: number;
  isArchivedSeason: boolean;
  selectedStatus: StatusFilter;
  targetDate: string | null;
  showTeamMark: boolean;
  onOpenComments: (tie: Tie) => void;
}

/** View "Liste": open rows on one vertical net line, starting at today or next matchday. */
export function MatchRows({
  ties,
  listKey,
  teamsById,
  venuesById,
  todayKey,
  nowMs,
  isArchivedSeason,
  selectedStatus,
  targetDate,
  showTeamMark,
  onOpenComments,
}: MatchRowsProps) {
  const { earlierTies, upcomingTies, showEarlier, revealEarlier, anchorRef } =
    useEarlierMatches(ties, listKey, {
      selectedStatus,
      isArchivedSeason,
      todayKey,
      targetDate,
    });

  const targetUpcomingIdx = useMemo(() => {
    if (!targetDate) return -1;
    return upcomingTies.findIndex(
      (t) => getBerlinDateKey(t.scheduledAt) === targetDate,
    );
  }, [targetDate, upcomingTies]);

  // Measured row height (~82 px desktop / ~96 px phone)
  const {
    count: drawnUpcoming,
    hasMore,
    loadMore,
    sentinelRef,
  } = useGrowingCount(
    upcomingTies.length,
    listKey,
    window.innerWidth >= 768 ? 82 : 96,
    {
      initial: 30,
      step: 24,
      minCount: targetUpcomingIdx >= 0 ? targetUpcomingIdx + 10 : 0,
    },
  );

  const visibleTies = useMemo(
    () =>
      showEarlier
        ? [...earlierTies, ...upcomingTies.slice(0, drawnUpcoming)]
        : upcomingTies.slice(0, drawnUpcoming),
    [showEarlier, earlierTies, upcomingTies, drawnUpcoming],
  );

  const monthGroups = useMemo<MonthGroup[]>(() => {
    const groups: MonthGroup[] = [];
    for (const tie of visibleTies) {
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
  }, [visibleTies]);

  const firstUpcomingId = upcomingTies[0]?.id ?? null;

  return (
    <div>
      {!showEarlier && earlierTies.length > 0 && (
        <div className="bw-sp-window-row mb-4">
          <button
            type="button"
            className="bw-sp-window-btn"
            onClick={revealEarlier}
          >
            Frühere Spiele ({earlierTies.length})
          </button>
        </div>
      )}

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
                itemRef={tie.id === firstUpcomingId ? anchorRef : undefined}
              />
            ))}
          </ul>
        </section>
      ))}

      {hasMore && (
        <div ref={sentinelRef} className="bw-sp-window-row mt-6">
          <button
            type="button"
            className="bw-sp-window-btn"
            onClick={loadMore}
          >
            Weitere Spiele anzeigen ({upcomingTies.length - drawnUpcoming})
          </button>
        </div>
      )}
    </div>
  );
}
