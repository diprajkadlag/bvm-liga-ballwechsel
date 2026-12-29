import { useState } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { ButtonLink } from '../../design/Button';
import { MatchRow, MatchRows } from '../../design/MatchRow';
import { describeTie } from '../../design/matchView';
import { SectionHead } from '../../design/SectionHead';
import { computeTeamRecord } from '../../domain/aggregation';
import { sortTeamsCanonical } from '../../types/domain';
import { SeasonRally } from './SeasonRally';
import { TeamList } from './TeamList';
import { TeamPicker } from './TeamPicker';

/** A finished season: every team in one line, or one team with its rally. */
export function SeasonReview({ now }: { now: Date }) {
  const {
    currentSeason,
    myTeam,
    myTeamId,
    standingsByTeamId,
    teams,
    teamsById,
    ties,
    withSeasonParam,
  } = useLeagueData();
  const [chosenId, setChosenId] = useState<string | null | undefined>(undefined);
  const team = chosenId === undefined ? myTeam : teamsById.get(chosenId ?? '');
  const ordered = sortTeamsCanonical(teams);
  const inScope = ties.filter((tie) => !team || tie.teamId === team.id);
  const last = inScope
    .filter((tie) => tie.status === 'completed')
    .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))
    .slice(0, 3);
  const records = (team ? [team] : ordered).map((item) => computeTeamRecord(item.id, ties));
  const sum = (key: 'wins' | 'draws' | 'losses' | 'matchesFor' | 'matchesAgainst') =>
    records.reduce((total, record) => total + record[key], 0);
  const facts: [string, string | number][] = [
    ['Siege', sum('wins')],
    ['Unentschieden', sum('draws')],
    ['Niederlagen', sum('losses')],
    ['Spiele', `${sum('matchesFor')}:${sum('matchesAgainst')}`],
  ];
  const groups = [
    { title: 'Senioren', list: ordered.filter((item) => item.category === 'senioren') },
    { title: 'Jugend', list: ordered.filter((item) => item.category === 'jugend') },
  ].filter((group) => group.list.length > 0);

  return (
    <>
      <h1 className="bw-display pt-6 md:pt-10">Saisonrückblick</h1>
      <p className="bw-lead mt-2 font-normal">
        {team ? `${team.shortName} in der ${team.division}` : 'Alle Mannschaften'},{' '}
        {currentSeason.label}
      </p>
      <div className="mt-4">
        <TeamPicker
          teams={ordered}
          value={team?.id ?? null}
          onChange={setChosenId}
          myTeamId={myTeamId}
          hasAll
          label="Mannschaft im Archiv wählen"
        />
      </div>
      <dl className="mt-6 flex flex-wrap gap-x-[1.125rem] gap-y-3 md:gap-x-10">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="bw-small">{label}</dt>
            <dd className="bw-title">{value}</dd>
          </div>
        ))}
      </dl>

      {team && inScope.length > 0 && (
        <section className="bw-section">
          <SectionHead
            title="Saison"
            action={<span className="bw-small">oben gewonnen, unten verloren</span>}
          />
          <SeasonRally key={team.id} team={team} ties={inScope} now={now} />
        </section>
      )}
      {!team && (
        <div className="bw-section grid items-start gap-x-16 gap-y-12 lg:grid-cols-2">
          {groups.map((group) => (
            <TeamList
              key={group.title}
              title={group.title}
              teams={group.list}
              ties={ties}
              standingsByTeamId={standingsByTeamId}
              myTeamId={myTeamId}
              now={now}
              onChoose={setChosenId}
            />
          ))}
        </div>
      )}

      {last.length > 0 && (
        <section className="bw-section max-w-[40rem]">
          <SectionHead
            title="Letzte Spiele"
            action={
              <ButtonLink
                kind="quiet"
                to={withSeasonParam(`/spielplan${team ? `?team=${team.id}` : ''}`)}
              >
                Alle Spiele
              </ButtonLink>
            }
          />
          <MatchRows>
            {last.map((tie) => (
              <MatchRow
                key={tie.id}
                view={describeTie(tie, teamsById.get(tie.teamId), now.getTime())}
                team={team ? undefined : teamsById.get(tie.teamId)}
                to={withSeasonParam(`/match/${tie.id}`)}
                showDay
              />
            ))}
          </MatchRows>
        </section>
      )}
    </>
  );
}
