import { lazy, Suspense, useMemo, useState } from 'react';
import { useCaptainAuth } from '../../context/CaptainAuthContext';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, ButtonAnchor, ButtonLink } from '../../design/Button';
import { TabLine } from '../../design/Choice';
import { count, glueNumber } from '../../design/format';
import { Icon } from '../../design/Icon';
import { MatchRow, MatchRows } from '../../design/MatchRow';
import { describeTie, isRunning, venueOf } from '../../design/matchView';
import { SectionHead } from '../../design/SectionHead';
import { Empty, Loading, Note } from '../../design/States';
import { isCurrentOrAhead } from '../../domain/tieStatus';
import type { Team, Tie } from '../../types/domain';
import { buildScheduleIcs, downloadIcsFile } from '../../utils/icsExport';
import { computePlayerStats } from '../../utils/playerStats';
import { LeagueTable, TableSource } from './LeagueTable';
import { LiveMatch } from './LiveMatch';
import { NextMatch } from './NextMatch';
import { PlayerStats, PlayerTable } from './PlayerStats';
import { Roster } from './Roster';
import { SeasonRally } from './SeasonRally';

/** The planner is large and only captains use it. */
const LineupPlanner = lazy(() =>
  import('./LineupPlanner').then((m) => ({ default: m.LineupPlanner })),
);

export type TeamTab =
  | 'overview'
  | 'spielplan'
  | 'tabelle'
  | 'bilanzen'
  | 'meldeliste'
  | 'planer';

const TABS: readonly { value: TeamTab; label: string }[] = [
  { value: 'overview', label: 'Überblick' },
  { value: 'spielplan', label: 'Spiele' },
  { value: 'tabelle', label: 'Tabelle' },
  { value: 'bilanzen', label: 'Bilanzen' },
  { value: 'meldeliste', label: 'Meldeliste' },
  { value: 'planer', label: 'Planer' },
];

interface TeamViewProps {
  team: Team;
  tab: TeamTab;
  onTab: (tab: TeamTab) => void;
  /** The star "Mein Team" was turned on or off. */
  onMine: (isMine: boolean) => void;
  now: Date;
}

/** Everything about one team. */
export function TeamView({ team, tab, onTab, onMine, now }: TeamViewProps) {
  const {
    clubConfig,
    isArchivedSeason,
    myTeamId,
    seasonId,
    standingsByTeamId,
    rostersByTeamId,
    teams,
    teamsById,
    ties,
    saveTie,
  } = useLeagueData();
  const { isUnlocked, openPinModal } = useCaptainAuth();
  const nameMode = clubConfig?.privacy.playerNameMode ?? 'full';
  const teamTies = useMemo(
    () =>
      ties
        .filter((tie) => tie.teamId === team.id)
        .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)),
    [team.id, ties],
  );
  const standings = standingsByTeamId.get(team.id);
  const table = standings?.rows ?? [];
  const place = table.find((row) => row.isBvm)?.rank;
  const isMine = team.id === myTeamId;
  const isMini = team.scoringFormat === 'nrw-6-21';
  const panelId = 'team-panel';

  return (
    <>
      <header className="bw-teamhead">
        <div className="min-w-0">
          <h1 className="bw-title">{team.shortName}</h1>
          <p>
            <span className="text-ink-soft">{glueNumber(team.division)}</span>
            {place !== undefined && (
              <span className="block font-medium">
                Platz {place} von {table.length}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          className="bw-chip"
          aria-pressed={isMine}
          onClick={() => onMine(!isMine)}
        >
          <Icon name="star" size={18} isFilled={isMine} />
          Mein Team
        </button>
      </header>

      <TabLine
        label={`Bereiche von ${team.shortName}`}
        tabs={TABS}
        value={tab}
        onChange={onTab}
        panelId={panelId}
      />

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${panelId}-${tab}`}
        className="pt-7 md:pt-10"
      >
        {tab === 'overview' && (
          <Overview team={team} ties={teamTies} now={now} onTab={onTab} />
        )}
        {tab === 'spielplan' && <TeamMatches team={team} ties={teamTies} now={now} />}
        {tab === 'tabelle' && (
          <>
            <LeagueTable standings={standings} team={team} />
            {standings && standings.rows.length > 0 && <TableSource standings={standings} />}
          </>
        )}
        {tab === 'bilanzen' && (
          <PlayerStats
            key={team.id}
            ties={ties}
            teamId={team.id}
            teamsById={teamsById}
            nameMode={nameMode}
          />
        )}
        {tab === 'meldeliste' && (
          <Roster
            key={team.id}
            roster={rostersByTeamId.get(team.id)}
            team={team}
            ties={ties}
            nameMode={nameMode}
            onOpenPlanner={isMini ? undefined : () => onTab('planer')}
            onOpenStats={() => onTab('bilanzen')}
          />
        )}
        {tab === 'planer' &&
          (isMini ? (
            <Empty
              title="Mini-Mannschaften brauchen keinen Planer"
              action={<Button onClick={() => onTab('meldeliste')}>Zur Meldeliste</Button>}
            >
              Mini-Mannschaften spielen 6 geschlechtsneutrale Disziplinen (1. D, 2. D, 1. E,
              2. E, 3. E, 4. E). Dafür gibt es hier keinen Planer. Nutze die Meldeliste oder
              trage die Aufstellung direkt in der Begegnung ein.
            </Empty>
          ) : (
            <Suspense fallback={<Loading text="Planer wird geladen" />}>
              <LineupPlanner
                key={`${seasonId}-${team.id}`}
                team={team}
                roster={rostersByTeamId.get(team.id)}
                allTeams={teams}
                rostersByTeamId={rostersByTeamId}
                teamTies={teamTies}
                isArchivedSeason={isArchivedSeason}
                isCaptainUnlocked={isUnlocked}
                onUnlockCaptain={() => openPinModal(team.id)}
                onApplyToTie={saveTie}
              />
            </Suspense>
          ))}
      </div>
    </>
  );
}

interface PanelProps {
  team: Team;
  ties: Tie[];
  now: Date;
}

function Overview({
  team,
  ties,
  now,
  onTab,
}: PanelProps & { onTab: (tab: TeamTab) => void }) {
  const { clubConfig, currentSeason, isArchivedSeason, standingsByTeamId, venuesById } =
    useLeagueData();
  const nowMs = now.getTime();
  const standings = standingsByTeamId.get(team.id);
  const current = isArchivedSeason
    ? undefined
    : (ties.find((tie) => isRunning(tie, nowMs)) ??
      ties.find((tie) => isCurrentOrAhead(tie, nowMs)));
  const best = useMemo(
    () => computePlayerStats(ties, { teamId: team.id, sortBy: 'wins' }).slice(0, 5),
    [team.id, ties],
  );

  if (ties.length === 0) {
    return (
      <Empty
        title={`${team.shortName} spielt in der ${team.division}`}
        action={
          team.externalUrl && (
            <ButtonAnchor kind="main" icon="external" href={team.externalUrl}>
              Spiele bei dbv.turnier.de
            </ButtonAnchor>
          )
        }
      >
        Termine, Ergebnisse und Tabelle dieser Liga stehen auf der Seite des Verbands. Die
        Meldeliste findest du hier.
      </Empty>
    );
  }

  return (
    <>
      {current ? (
        <CurrentMatch tie={current} team={team} now={now} />
      ) : (
        <p className="bw-lead">
          {isArchivedSeason
            ? `${currentSeason.label} ist abgeschlossen.`
            : ties.every((tie) => tie.status === 'cancelled')
              ? `Alle ${ties.length} Spiele dieser Saison sind abgesagt.`
              : 'In dieser Saison sind keine Spiele mehr geplant.'}
        </p>
      )}

      <section className="bw-section">
        <SectionHead
          title="Saison"
          action={<span className="bw-small">oben gewonnen, unten verloren</span>}
        />
        <SeasonRally key={team.id} team={team} ties={ties} now={now} />
      </section>

      <div className="bw-section grid items-start gap-x-16 gap-y-13 lg:grid-cols-2">
        {standings && standings.rows.length > 0 && (
          <section>
            <SectionHead
              title="Tabelle"
              action={
                <Button kind="quiet" onClick={() => onTab('tabelle')}>
                  Ganze Tabelle
                </Button>
              }
            />
            <LeagueTable standings={standings} team={team} isShort />
          </section>
        )}
        {best.length > 0 && (
          <section>
            <SectionHead
              title="Meiste Siege"
              action={
                <Button kind="quiet" onClick={() => onTab('bilanzen')}>
                  Alle Bilanzen
                </Button>
              }
            />
            <PlayerTable
              rows={best}
              nameMode={clubConfig?.privacy.playerNameMode ?? 'full'}
              isShort
            />
          </section>
        )}
      </div>
      {!venuesById.size && <Note>Die Hallen konnten nicht geladen werden.</Note>}
    </>
  );
}

/** The match that is running now, or the next one. */
function CurrentMatch({ tie, team, now }: { tie: Tie; team: Team; now: Date }) {
  const { venuesById } = useLeagueData();
  const view = describeTie(tie, team, now.getTime());
  const venue = venueOf(tie, venuesById);
  return view.state === 'live' ? (
    <LiveMatch view={view} team={team} venue={venue} />
  ) : (
    <NextMatch view={view} team={team} venue={venue} now={now} />
  );
}

function TeamMatches({ team, ties, now }: PanelProps) {
  const { currentSeason, isArchivedSeason, seasonId, teamsById, venuesById, withSeasonParam } =
    useLeagueData();
  const [isSaved, setIsSaved] = useState(false);
  const views = ties.map((tie) => describeTie(tie, team, now.getTime()));
  const coming = views.filter((view) =>
    ['live', 'begun', 'upcoming', 'postponed'].includes(view.state),
  );
  const past = views.filter((view) => !coming.includes(view)).reverse();

  if (views.length === 0) {
    return (
      <Empty
        title="Keine Spiele hinterlegt"
        action={
          team.externalUrl && (
            <ButtonAnchor kind="main" icon="external" href={team.externalUrl}>
              Spiele bei dbv.turnier.de
            </ButtonAnchor>
          )
        }
      >
        Die Spiele der {team.division} stehen auf der Seite des Verbands.
      </Empty>
    );
  }

  const save = () => {
    downloadIcsFile(
      `bvm-liga-${seasonId}-${team.id}.ics`,
      buildScheduleIcs({
        ties,
        teamsById,
        venuesById,
        seasonId,
        calendarName: `${team.shortName}, ${currentSeason.label}`,
      }),
    );
    setIsSaved(true);
    window.setTimeout(() => setIsSaved(false), 4000);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button icon={isSaved ? 'check' : 'calendarAdd'} onClick={save}>
          {isSaved
            ? `${count(ties.length, 'Termin', 'Termine')} gespeichert`
            : 'Alle Termine in den Kalender'}
        </Button>
        <ButtonLink
          kind="quiet"
          to={withSeasonParam(`/spielplan?cat=${team.category}&team=${team.id}`)}
        >
          Im Spielplan öffnen
        </ButtonLink>
      </div>
      <div className="mt-10 grid items-start gap-x-16 gap-y-13 lg:grid-cols-2">
        {[
          { title: isArchivedSeason ? 'Nicht gespielt' : 'Kommt noch', list: coming },
          { title: 'Gespielt', list: past },
        ].map(
          ({ title, list }) =>
            list.length > 0 && (
              <section key={title}>
                <h2 className="bw-title mb-3">
                  {title} <span className="font-light">{list.length}</span>
                </h2>
                <MatchRows>
                  {list.map((view) => (
                    <MatchRow
                      key={view.tie.id}
                      view={view}
                      to={withSeasonParam(`/match/${view.tie.id}`)}
                    />
                  ))}
                </MatchRows>
              </section>
            ),
        )}
      </div>
    </>
  );
}
