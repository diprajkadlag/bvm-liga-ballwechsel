import { useMemo } from 'react';
import { dayShort, glueNumber } from '../../design/format';
import { describeTie, type MatchView } from '../../design/matchView';
import { RallySpark } from '../../design/RallySpark';
import { TeamMark } from '../../design/TeamMark';
import { isCurrentOrAhead } from '../../domain/tieStatus';
import type { Team, TeamStandings, Tie } from '../../types/domain';

interface TeamListProps {
  title: string;
  teams: readonly Team[];
  ties: readonly Tie[];
  standingsByTeamId: Map<string, TeamStandings>;
  myTeamId: string | null;
  now: Date;
  onChoose: (teamId: string) => void;
}

/** All teams with their season in one line: next match, rally and place. */
export function TeamList({
  title,
  teams,
  ties,
  standingsByTeamId,
  myTeamId,
  now,
  onChoose,
}: TeamListProps) {
  const viewsByTeam = useMemo(() => {
    const map = new Map<string, MatchView[]>();
    const sorted = [...ties].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    for (const team of teams) {
      map.set(
        team.id,
        sorted
          .filter((tie) => tie.teamId === team.id)
          .map((tie) => describeTie(tie, team, now.getTime())),
      );
    }
    return map;
  }, [now, teams, ties]);

  return (
    <section>
      <div className="bw-teamlist-head">
        <h2 className="bw-title">{title}</h2>
        <span className="bw-teamlist-season" aria-hidden="true">
          Saison
        </span>
        <span aria-hidden="true">Platz</span>
      </div>
      <ul>
        {teams.map((team) => {
          const views = viewsByTeam.get(team.id) ?? [];
          const next = views.find((view) => isCurrentOrAhead(view.tie, now.getTime()));
          const table = standingsByTeamId.get(team.id)?.rows ?? [];
          const place = table.find((row) => row.isBvm)?.rank;
          return (
            <li key={team.id}>
              <button
                type="button"
                className="bw-teamrow"
                onClick={() => onChoose(team.id)}
                aria-label={rowLabel(team, place, table.length, next)}
              >
                <TeamMark team={team} className="bw-teamrow-mark" />
                <span className="bw-teamrow-info">
                  <span className="block font-semibold">
                    {team.shortName}
                    {team.id === myTeamId && (
                      <span className="font-normal text-ink-soft">, mein Team</span>
                    )}
                  </span>
                  <span className="bw-small bw-fit block">{glueNumber(team.division)}</span>
                </span>
                {views.length > 0 ? (
                  <RallySpark
                    flights={views.map((view) => view.flight)}
                    className="bw-teamrow-season"
                  />
                ) : (
                  <span className="bw-small bw-teamrow-season">Ergebnisse beim DBV</span>
                )}
                <span className={`bw-teamrow-place ${place === 1 ? 'is-first' : ''}`}>
                  {place ?? ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function rowLabel(
  team: Team,
  place: number | undefined,
  size: number,
  next: MatchView | undefined,
): string {
  return [
    `${team.shortName}, ${team.division}`,
    place ? `Platz ${place} von ${size}` : null,
    next
      ? `nächstes Spiel ${dayShort(next.tie.scheduledAt)} ${
          next.tie.isHome ? 'gegen' : 'bei'
        } ${next.opponentName}`
      : null,
  ]
    .filter(Boolean)
    .join(', ');
}
