import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTodayKey } from '../components/live/useTodayKey';
import { DayLine } from '../components/season/DayLine';
import { MatchDay } from '../components/season/MatchDay';
import { NoMatchDay } from '../components/season/NoMatchDay';
import { SeasonReview } from '../components/season/SeasonReview';
import { useLeagueData } from '../context/LeagueDataContext';
import { LoadError, Loading } from '../design/States';
import { useNow } from '../design/useNow';
import { buildLiveDateStrip, filterTiesForDate } from '../domain/liveDateStrip';
import { getBerlinDateKey } from '../domain/timezone';

/**
 * What happens today? On a match day: all matches of the club. On a day
 * without a match: what comes next. In an old season: a look back.
 *
 *   date = YYYY-MM-DD, only for other days than today
 */
export function LivePage() {
  const { loading, error, isArchivedSeason, myTeamId, reload, teamsById, ties } =
    useLeagueData();
  const [params, setParams] = useSearchParams();
  const now = useNow();
  const today = useTodayKey();

  const days = useMemo(
    () => buildLiveDateStrip(ties, today, myTeamId),
    [myTeamId, ties, today],
  );
  const asked = params.get('date');
  const day = asked && days.some((entry) => entry.dateKey === asked) ? asked : today;
  const played = useMemo(
    () => filterTiesForDate(ties, day, today, myTeamId, teamsById),
    [day, myTeamId, teamsById, ties, today],
  );
  const cancelled = useMemo(
    () =>
      ties.filter(
        (tie) => tie.status === 'cancelled' && getBerlinDateKey(tie.scheduledAt) === day,
      ),
    [day, ties],
  );

  if (loading) return <Loading />;
  if (error) return <LoadError message={error} onRetry={() => void reload()} />;
  if (isArchivedSeason) return <SeasonReview now={now} />;

  const chooseDay = (dateKey: string) => {
    const next = new URLSearchParams(params);
    if (dateKey === today) next.delete('date');
    else next.set('date', dateKey);
    setParams(next, { replace: true });
  };

  return (
    <div className="pt-3">
      <DayLine days={days} value={day} onChange={chooseDay} />
      {played.length > 0 ? (
        <MatchDay
          key={day}
          dateKey={day}
          isToday={day === today}
          ties={[...played, ...cancelled]}
          now={now}
        />
      ) : (
        <NoMatchDay cancelled={cancelled} now={now} />
      )}
    </div>
  );
}
