import { useState } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { ButtonAnchor, ButtonLink } from '../../design/Button';
import { dayShort, daysUntil, inDays } from '../../design/format';
import { MatchCard } from '../../design/MatchCard';
import { MatchRow, MatchRows } from '../../design/MatchRow';
import { describeTie, venueOf } from '../../design/matchView';
import { SectionHead } from '../../design/SectionHead';
import { Empty } from '../../design/States';
import { isCurrentOrAhead } from '../../domain/tieStatus';
import { getBerlinDateKey } from '../../domain/timezone';
import { sortTeamsCanonical, type Team, type Tie } from '../../types/domain';
import { NextMatch } from './NextMatch';
import { TeamPicker } from './TeamPicker';

interface NoMatchDayProps {
  /** Matches that were planned for today and are cancelled. */
  cancelled: readonly Tie[];
  now: Date;
}

/** Nobody plays today: what comes next, and what was the last result? */
export function NoMatchDay({ cancelled, now }: NoMatchDayProps) {
  const { myTeam, myTeamId, teams, teamsById, ties, venuesById, withSeasonParam } =
    useLeagueData();
  // undefined = nobody has chosen yet, so my team is open
  const [chosenId, setChosenId] = useState<string | null | undefined>(undefined);
  const team = chosenId === undefined ? myTeam : teamsById.get(chosenId ?? '');
  const nowMs = now.getTime();

  const inScope = ties
    .filter((tie) => !team || tie.teamId === team.id)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const ahead = inScope.filter((tie) => isCurrentOrAhead(tie, nowMs));
  const results = inScope.filter((tie) => tie.status === 'completed').reverse();
  const next = ahead[0];
  const [lastOfTeam, ...before] = results;

  const row = (tie: Tie, showDay = false) => (
    <MatchRow
      key={tie.id}
      view={describeTie(tie, teamsById.get(tie.teamId), nowMs)}
      team={teamsById.get(tie.teamId)}
      venue={venueOf(tie, venuesById)}
      to={withSeasonParam(`/match/${tie.id}`)}
      showDay={showDay}
    />
  );
  const allResults = (
    <ButtonLink
      kind="quiet"
      to={withSeasonParam(
        `/spielplan?${team ? `team=${team.id}&` : 'cat=all&team=all&'}status=completed`,
      )}
    >
      Alle Ergebnisse
    </ButtonLink>
  );

  return (
    <>
      <h1 className="bw-title pt-6 md:pt-10">Heute kein Spiel</h1>
      {cancelled.length > 0 && (
        <MatchRows hasNet={false} className="mt-3 max-w-[34rem]">
          {cancelled.map((tie) => row(tie))}
        </MatchRows>
      )}
      <div className="mt-3 mb-6 md:mb-10">
        <TeamPicker
          teams={sortTeamsCanonical(teams)}
          value={team?.id ?? null}
          onChange={setChosenId}
          myTeamId={myTeamId}
          hasAll
        />
      </div>

      {team ? (
        <>
          {next ? (
            <NextMatch
              view={describeTie(next, team, nowMs)}
              team={team}
              venue={venueOf(next, venuesById)}
              now={now}
            />
          ) : (
            <NothingPlanned team={team} />
          )}
          {lastOfTeam && (
            <section className="bw-section">
              <SectionHead title="Letzte Spiele" action={allResults} />
              <div className="bw-daylines">
                <MatchCard
                  view={describeTie(lastOfTeam, team, nowMs)}
                  team={team}
                  to={withSeasonParam(`/match/${lastOfTeam.id}`)}
                  drawPrefix="last"
                  showDay
                />
                {before.length > 0 && (
                  <MatchRows>
                    {before.slice(0, 3).map((tie) => (
                      <MatchRow
                        key={tie.id}
                        view={describeTie(tie, team, nowMs)}
                        to={withSeasonParam(`/match/${tie.id}`)}
                      />
                    ))}
                  </MatchRows>
                )}
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="bw-daylines">
          {next ? (
            <section>
              <h2 className="mb-1.5 font-semibold">
                Nächster Spieltag {inDays(daysUntil(next.scheduledAt, now))}
              </h2>
              <p className="bw-display">{dayShort(next.scheduledAt)}</p>
              <MatchRows className="mt-4">
                {ahead
                  .filter(
                    (tie) =>
                      getBerlinDateKey(tie.scheduledAt) === getBerlinDateKey(next.scheduledAt),
                  )
                  .map((tie) => row(tie))}
              </MatchRows>
            </section>
          ) : (
            <Empty title="Keine Spiele mehr geplant">
              Sobald der Verband neue Termine veröffentlicht, stehen sie hier.
            </Empty>
          )}
          {results.length > 0 && (
            <section>
              <SectionHead title="Letzte Ergebnisse" action={allResults} />
              <MatchRows>{results.slice(0, 6).map((tie) => row(tie, true))}</MatchRows>
            </section>
          )}
        </div>
      )}
    </>
  );
}

function NothingPlanned({ team }: { team: Team }) {
  return (
    <Empty
      title={`Keine Termine von ${team.shortName}`}
      action={
        team.externalUrl && (
          <ButtonAnchor kind="main" icon="external" href={team.externalUrl}>
            Spiele bei dbv.turnier.de
          </ButtonAnchor>
        )
      }
    >
      Hier sind keine weiteren Spiele der {team.division} hinterlegt.
    </Empty>
  );
}
