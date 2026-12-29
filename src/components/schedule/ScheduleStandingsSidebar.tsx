import { Fragment } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, ButtonLink } from '../../design/Button';
import { glueNumber } from '../../design/format';
import { nameClass } from '../../design/MatchCard';
import { Score } from '../../design/Score';
import { TeamMark } from '../../design/TeamMark';
import { computeTeamRecord } from '../../domain/aggregation';
import { getTeamStandingRank } from '../../domain/standings';
import {
  sortTeamsCanonical,
  type Team,
  type TeamStandings,
  type Tie,
} from '../../types/domain';

export interface ScheduleStandingsProps {
  teams: Team[];
  ties: Tie[];
  standings: TeamStandings[];
  standingsByTeamId: Map<string, TeamStandings>;
  selectedTeam: string;
  onSelectTeam: (teamId: string) => void;
}

/**
 * Compact standings table (for one selected team) or team list with rank &
 * points (when showing all teams). Reused in both the desktop sidebar and the
 * mobile Table dialog.
 */
export function ScheduleStandingsContent({
  teams,
  ties,
  standings,
  standingsByTeamId,
  selectedTeam,
  onSelectTeam,
}: ScheduleStandingsProps) {
  const { withSeasonParam } = useLeagueData();
  const orderedTeams = sortTeamsCanonical(teams);
  const selectedTeamMeta =
    selectedTeam === 'all'
      ? undefined
      : orderedTeams.find((t) => t.id === selectedTeam);
  const selectedStandings =
    selectedTeam === 'all' ? undefined : standingsByTeamId.get(selectedTeam);
  const rows = selectedStandings ? selectedStandings.rows : [];

  if (rows.length > 0 && selectedStandings && selectedTeamMeta) {
    return (
      <div>
        <div className="bw-sp-side-head">
          <div className="min-w-0">
            <h2 className="bw-sp-side-title">
              {glueNumber(selectedStandings.division)}
            </h2>
            <p className="bw-small">{selectedTeamMeta.shortName}</p>
          </div>
          <Button kind="quiet" onClick={() => onSelectTeam('all')}>
            Alle Teams
          </Button>
        </div>

        <table className="bw-sp-side-table">
          <caption className="sr-only">
            Tabelle {selectedStandings.division}
          </caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Platz</span>
              </th>
              <th scope="col">Team</th>
              <th scope="col">Sp.</th>
              <th scope="col">Pkt.</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const next = rows[index + 1];
              const isLastUp =
                row.zone === 'promotion' && next?.zone !== 'promotion';
              const isLastSafe =
                next?.zone === 'relegation' && row.zone !== 'relegation';
              const name = glueNumber(row.teamName);
              return (
                <Fragment key={`${row.rank}-${row.teamName}`}>
                  <tr className={row.isBvm ? 'is-own' : undefined}>
                    <td className="bw-sp-rank">{row.rank}</td>
                    <th scope="row">
                      <span className="flex items-center gap-2">
                        <TeamMark
                          clubName={row.teamName}
                          className="bw-sp-side-crest"
                        />
                        <span className={nameClass(name)}>{name}</span>
                      </span>
                    </th>
                    <td>{row.played}</td>
                    <td>
                      <Score
                        home={row.leaguePointsFor}
                        guest={row.leaguePointsAgainst}
                        size="s"
                      />
                    </td>
                  </tr>
                  {isLastUp && (
                    <tr className="bw-zone is-above">
                      <td colSpan={4}>Aufstieg</td>
                    </tr>
                  )}
                  {isLastSafe && (
                    <tr className="bw-zone">
                      <td colSpan={4}>Abstieg</td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>

        <p className="mt-3">
          <ButtonLink
            kind="quiet"
            to={withSeasonParam(
              `/teams?tab=tabelle&team=${selectedTeamMeta.id}`,
            )}
          >
            Ganze Tabelle öffnen
          </ButtonLink>
        </p>
      </div>
    );
  }

  const seniors = orderedTeams.filter((t) => t.category === 'senioren');
  const youth = orderedTeams.filter((t) => t.category === 'jugend');
  const groups = [
    { title: 'Senioren', list: seniors },
    { title: 'Jugend', list: youth },
  ].filter((g) => g.list.length > 0);

  return (
    <div>
      <div className="bw-sp-side-head">
        <h2 className="bw-sp-side-title">Mannschaften</h2>
        <span className="bw-small">{orderedTeams.length}</span>
      </div>

      <div className="bw-sp-side-teams">
        {groups.map((group) => (
          <div key={group.title}>
            {groups.length > 1 && (
              <p className="bw-sp-side-group">{group.title}</p>
            )}
            <ul>
              {group.list.map((team) => {
                const rec = computeTeamRecord(team.id, ties);
                const rank = getTeamStandingRank(standings, team.id);
                const active = selectedTeam === team.id;
                const teamStanding = standingsByTeamId.get(team.id);
                const isExternalOnly =
                  (!teamStanding || teamStanding.rows.length === 0) &&
                  Boolean(team.externalUrl) &&
                  rec.played === 0;

                return (
                  <li key={team.id}>
                    <button
                      type="button"
                      className="bw-sp-side-team"
                      aria-pressed={active}
                      onClick={() => onSelectTeam(active ? 'all' : team.id)}
                    >
                      <TeamMark team={team} />
                      <span className="min-w-0">
                        <span className="block font-semibold leading-tight">
                          {team.shortName}
                        </span>
                        <span className="bw-small bw-fit block">
                          {glueNumber(team.division)}
                        </span>
                      </span>
                      <span className="text-right">
                        {isExternalOnly ? (
                          <span className="bw-small">DBV</span>
                        ) : (
                          <>
                            <Score
                              home={rec.leaguePointsFor}
                              guest={rec.leaguePointsAgainst}
                              size="s"
                            />
                            {rank !== null && (
                              <span className="bw-small block">
                                Platz {rank}
                              </span>
                            )}
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <p className="mt-3">
        <ButtonLink kind="quiet" to={withSeasonParam('/teams?tab=tabelle')}>
          Alle Tabellen öffnen
        </ButtonLink>
      </p>
    </div>
  );
}

/** Desktop sticky sidebar showing the mini table or team overview. */
export function ScheduleStandingsSidebar(props: ScheduleStandingsProps) {
  return (
    <aside
      aria-label="Ligatabelle und Mannschaften"
      className="bw-sp-sidebar-desk"
    >
      <ScheduleStandingsContent {...props} />
    </aside>
  );
}
