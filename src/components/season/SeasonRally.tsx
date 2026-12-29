import { useMemo, useState } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { ButtonLink } from '../../design/Button';
import {
  clock,
  dayLong,
  dayNumeric,
  hallName,
  inDays,
  daysUntil,
  monthShort,
  weekday,
} from '../../design/format';
import { LiveTag } from '../../design/MatchCard';
import { OpponentName } from '../../design/MatchRow';
import { describeTie, venueOf, type MatchView } from '../../design/matchView';
import { Rally, type RallyItem } from '../../design/Rally';
import { Score } from '../../design/Score';
import type { Team, Tie } from '../../types/domain';

interface SeasonRallyProps {
  team: Team;
  /** All matches of this team in this season. */
  ties: readonly Tie[];
  now: Date;
}

/**
 * The season of a team as one long rally, with the match under the thumb
 * written out below it. It starts with the last result.
 */
export function SeasonRally({ team, ties, now }: SeasonRallyProps) {
  const { seasonId, venuesById, withSeasonParam } = useLeagueData();
  const views = useMemo(
    () =>
      [...ties]
        .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
        .map((tie) => describeTie(tie, team, now.getTime())),
    [now, team, ties],
  );
  const items = useMemo<RallyItem[]>(
    () =>
      views.map((view) => ({
        id: view.tie.id,
        flight: view.flight,
        label: view.sentence,
        foot: `${weekday(view.tie.scheduledAt)} ${dayNumeric(view.tie.scheduledAt)}`,
        month: monthShort(view.tie.scheduledAt),
      })),
    [views],
  );
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen =
    views.find((view) => view.tie.id === chosenId) ??
    views.find((view) => view.state === 'live') ??
    [...views].reverse().find((view) => view.isPlayed) ??
    views[0];
  if (!chosen) return null;

  return (
    <div className="bw-season-rally">
      <Rally
        items={items}
        selectedId={chosen.tie.id}
        onSelect={setChosenId}
        label={`Saison von ${team.shortName}`}
        drawKey={`${seasonId}-${team.id}`}
      />
      <RallyStage
        view={chosen}
        hall={hallText(chosen, venuesById)}
        days={inDays(daysUntil(chosen.tie.scheduledAt, now))}
        to={withSeasonParam(`/match/${chosen.tie.id}`)}
      />
    </div>
  );
}

function hallText(
  view: MatchView,
  venuesById: ReturnType<typeof useLeagueData>['venuesById'],
): string | null {
  const venue = venueOf(view.tie, venuesById);
  return venue ? hallName(venue) : null;
}

/** The match in the window: result, opponent, day and hall. */
function RallyStage({
  view,
  hall,
  days,
  to,
}: {
  view: MatchView;
  hall: string | null;
  days: string;
  to: string;
}) {
  const { tie, score } = view;
  return (
    <div className="bw-stage">
      <div className="bw-stage-number">
        {score ? (
          <Score home={score[0]} guest={score[1]} className="bw-stage-score" />
        ) : (
          <span className="bw-stage-score font-light">{dayNumeric(tie.scheduledAt)}</span>
        )}
      </div>
      <div className="min-w-0">
        <p>
          <OpponentName view={view} className="bw-lead" />
        </p>
        <p className="font-medium">
          {view.state === 'live' ? (
            <>
              <LiveTag /> {view.longWord}
            </>
          ) : view.state === 'upcoming' ? (
            `Kommt noch, ${days}`
          ) : (
            view.longWord
          )}
        </p>
        <p className="bw-small">
          {dayLong(tie.scheduledAt)}, {clock(tie.scheduledAt)}
          {hall && (
            <>
              <br />
              {hall}
            </>
          )}
        </p>
      </div>
      <ButtonLink kind="quiet" to={to} className="bw-stage-link">
        {view.isPlayed ? 'Zum Spielbericht' : 'Zum Spiel'}
      </ButtonLink>
    </div>
  );
}
