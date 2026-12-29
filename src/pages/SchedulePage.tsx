import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTodayKey } from '../components/live/useTodayKey';
import { CalendarScheduleView } from '../components/schedule/CalendarScheduleView';
import { HallDirectoryView } from '../components/schedule/HallDirectoryView';
import { MatchCards, MatchRows } from '../components/schedule/MatchLists';
import {
  ScheduleFilters,
  type StatusFilter,
  type VenueFilter,
} from '../components/schedule/ScheduleFilters';
import {
  ScheduleStandingsContent,
  ScheduleStandingsSidebar,
} from '../components/schedule/ScheduleStandingsSidebar';
import { TurnierComments } from '../components/schedule/TurnierComments';
import { WeekendScheduleView } from '../components/schedule/WeekendScheduleView';
import { useLeagueData } from '../context/LeagueDataContext';
import { Button, ButtonAnchor } from '../design/Button';
import { Chips, TabLine, type TabOption } from '../design/Choice';
import { Dialog } from '../design/Dialog';
import { count } from '../design/format';
import { Empty, LoadError, Loading, Note } from '../design/States';
import { useNow } from '../design/useNow';
import { sortScheduleTies } from '../domain/scheduleSort';
import {
  sortTeamsCanonical,
  type CategoryFilter,
  type Tie,
} from '../types/domain';
import { buildScheduleIcs, downloadIcsFile } from '../utils/icsExport';
import '../design/spielplan.css';

type ScheduleViewMode =
  | 'karten'
  | 'liste'
  | 'kalender'
  | 'wochenende'
  | 'hallen';

const VIEW_TABS: readonly TabOption<ScheduleViewMode>[] = [
  { value: 'karten', label: 'Karten' },
  { value: 'liste', label: 'Liste' },
  { value: 'kalender', label: 'Kalender' },
  { value: 'wochenende', label: 'Wochenende' },
  { value: 'hallen', label: 'Hallen' },
];

export function SchedulePage() {
  const {
    loading,
    error,
    reload,
    clubConfig,
    currentSeason,
    seasonId,
    isArchivedSeason,
    myTeamId,
    myTeam,
    teams,
    teamsById,
    venuesById,
    halls,
    ties,
    standings,
    standingsByTeamId,
  } = useLeagueData();
  const [searchParams, setSearchParams] = useSearchParams();
  const now = useNow();
  const nowMs = now.getTime();
  const todayKey = useTodayKey();

  const [icsNotice, setIcsNotice] = useState<string | null>(null);
  const [tableOpen, setTableOpen] = useState(false);
  const [commentDialogTie, setCommentDialogTie] = useState<Tie | null>(null);

  useEffect(() => {
    if (!icsNotice) return;
    const timer = window.setTimeout(() => setIcsNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [icsNotice]);

  const rawView = searchParams.get('view') || 'karten';
  const viewMode: ScheduleViewMode =
    rawView === 'liste' ||
    rawView === 'kalender' ||
    rawView === 'wochenende' ||
    rawView === 'hallen'
      ? rawView
      : 'karten';

  const enableYouth = clubConfig?.enableYouthCategory ?? false;
  const hasExplicitCat = searchParams.has('cat');
  const hasExplicitTeam = searchParams.has('team');
  const rawCat = searchParams.get('cat') || 'all';
  const linkedTeam = teamsById.get(searchParams.get('team') ?? '');
  const selectedCategory: CategoryFilter = !enableYouth
    ? 'senioren'
    : hasExplicitCat
      ? rawCat === 'senioren' || rawCat === 'jugend'
        ? rawCat
        : 'all'
      : myTeam
        ? // A link to a team shows this team, also when the favourite is another one
          (linkedTeam ?? myTeam).category
        : 'all';

  // A team that does not play in this season counts as "all teams"
  const selectedTeam = hasExplicitTeam
    ? (linkedTeam?.id ?? 'all')
    : myTeam &&
        (selectedCategory === 'all' || myTeam.category === selectedCategory)
      ? myTeam.id
      : 'all';
  const selectedVenue = (searchParams.get('venue') || 'all') as VenueFilter;
  const selectedStatus = (searchParams.get('status') || 'all') as StatusFilter;
  const targetDate = searchParams.get('date');

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  const handleCategoryChange = (nextCat: CategoryFilter) => {
    const next = new URLSearchParams(searchParams);
    next.set('cat', nextCat);
    if (
      !hasExplicitTeam ||
      (selectedTeam !== 'all' &&
        nextCat !== 'all' &&
        teamsById.get(selectedTeam)?.category !== nextCat)
    ) {
      next.set('team', 'all');
    }
    setSearchParams(next, { replace: true });
  };

  const allSortedTeams = useMemo(() => sortTeamsCanonical(teams), [teams]);
  const seniorCount = useMemo(
    () => allSortedTeams.filter((t) => t.category === 'senioren').length,
    [allSortedTeams],
  );
  const youthCount = useMemo(
    () => allSortedTeams.filter((t) => t.category === 'jugend').length,
    [allSortedTeams],
  );

  const visibleTeams = useMemo(() => {
    if (selectedCategory === 'senioren') {
      return allSortedTeams.filter((t) => t.category === 'senioren');
    }
    if (selectedCategory === 'jugend') {
      return allSortedTeams.filter((t) => t.category === 'jugend');
    }
    return allSortedTeams;
  }, [allSortedTeams, selectedCategory]);

  const scopedTies = useMemo(() => {
    if (selectedCategory === 'senioren') {
      return ties.filter((t) => t.category === 'senioren');
    }
    if (selectedCategory === 'jugend') {
      return ties.filter((t) => t.category === 'jugend');
    }
    return ties;
  }, [ties, selectedCategory]);

  const filteredTies = useMemo(() => {
    const filtered = scopedTies.filter((tie) => {
      if (selectedTeam !== 'all' && tie.teamId !== selectedTeam) return false;
      if (selectedVenue === 'home' && !tie.isHome) return false;
      if (selectedVenue === 'away' && tie.isHome) return false;
      if (
        selectedStatus === 'upcoming' &&
        tie.status !== 'scheduled' &&
        tie.status !== 'live' &&
        tie.status !== 'postponed'
      ) {
        return false;
      }
      if (selectedStatus === 'completed' && tie.status !== 'completed') {
        return false;
      }
      return true;
    });
    return sortScheduleTies(filtered, selectedStatus);
  }, [scopedTies, selectedTeam, selectedVenue, selectedStatus]);

  const weekendTies = useMemo(
    () =>
      selectedTeam === 'all'
        ? scopedTies
        : scopedTies.filter((t) => t.teamId === selectedTeam),
    [scopedTies, selectedTeam],
  );
  const shownTies = viewMode === 'wochenende' ? weekendTies : filteredTies;
  const listKey = [
    seasonId,
    selectedCategory,
    selectedTeam,
    selectedVenue,
    selectedStatus,
  ].join();

  const handleExportIcs = () => {
    const teamLabel =
      selectedTeam === 'all'
        ? '1. BV Mülheim'
        : teamsById.get(selectedTeam)?.name ?? selectedTeam;
    const calName = `BVM Liga — ${teamLabel} (${currentSeason.shortLabel})`;
    const ics = buildScheduleIcs({
      ties: shownTies,
      teamsById,
      venuesById,
      seasonId,
      calendarName: calName,
    });
    const fileSlug = selectedTeam === 'all' ? 'alle-teams' : selectedTeam;
    const filename = `bvm-liga-${seasonId}-${fileSlug}.ics`;
    downloadIcsFile(filename, ics);
    setIcsNotice(
      `Download gestartet: ${filename} (${count(shownTies.length, 'Termin', 'Termine')})`,
    );
  };

  const resetFilters = () => {
    const next = new URLSearchParams();
    next.set('view', viewMode);
    if (enableYouth) next.set('cat', 'all');
    next.set('team', 'all');
    next.set('venue', 'all');
    next.set('status', 'all');
    if (isArchivedSeason) next.set('season', currentSeason.id);
    setSearchParams(next, { replace: true });
  };

  if (loading) {
    return (
      <div className="bw-sp-loading">
        <Loading text="Spielplan wird geladen" />
      </div>
    );
  }
  if (error) return <LoadError message={error} onRetry={() => void reload()} />;

  const showSidebarLayout =
    viewMode === 'karten' || viewMode === 'liste' || viewMode === 'kalender';
  const showTeamMarkInList = selectedTeam === 'all';
  const selectedTeamMeta =
    selectedTeam === 'all' ? undefined : teamsById.get(selectedTeam);
  const emptyAction = (
    <>
      <Button kind="main" onClick={resetFilters}>
        Alle Spiele anzeigen
      </Button>
      {selectedTeamMeta?.externalUrl &&
        selectedVenue === 'all' &&
        selectedStatus === 'all' && (
          <ButtonAnchor icon="external" href={selectedTeamMeta.externalUrl}>
            Spiele bei dbv.turnier.de
          </ButtonAnchor>
        )}
    </>
  );

  return (
    <div className="bw-sp-top">
      <header className="bw-sp-head">
        <h1 className="bw-sp-h1">Spielplan</h1>
        <div className="bw-sp-head-actions">
          {viewMode !== 'hallen' && (
            <Button
              icon="calendarAdd"
              disabled={shownTies.length === 0}
              onClick={handleExportIcs}
              aria-label="Spielplan in den Kalender speichern"
            >
              <span className="max-sm:hidden">In den Kalender</span>
              <span className="sm:hidden">Kalender</span>
            </Button>
          )}
        </div>
      </header>

      <div className="bw-sp-tabs">
        <TabLine
          label="Spielplan-Ansicht"
          tabs={VIEW_TABS}
          value={viewMode}
          onChange={(nextView) => updateParam('view', nextView)}
          panelId="spielplan-panel"
        />
      </div>

      {viewMode !== 'hallen' ? (
        <ScheduleFilters
          enableYouth={enableYouth}
          selectedCategory={selectedCategory}
          selectedTeam={selectedTeam}
          selectedVenue={selectedVenue}
          selectedStatus={selectedStatus}
          showVenueAndStatus={viewMode !== 'wochenende'}
          showTableButton={showSidebarLayout}
          visibleTeams={visibleTeams}
          allTeamsCount={allSortedTeams.length}
          seniorCount={seniorCount}
          youthCount={youthCount}
          myTeamId={myTeamId}
          matchCount={shownTies.length}
          onCategoryChange={handleCategoryChange}
          onTeamChange={(val) => updateParam('team', val)}
          onVenueChange={(val) => updateParam('venue', val)}
          onStatusChange={(val) => updateParam('status', val)}
          onReset={resetFilters}
          onOpenTable={() => setTableOpen(true)}
        />
      ) : (
        enableYouth && (
          <div className="mt-3">
            <Chips
              label="Kategorie wählen"
              value={selectedCategory}
              onChange={handleCategoryChange}
              options={[
                { value: 'all', label: 'Alle', count: allSortedTeams.length },
                { value: 'senioren', label: 'Senioren', count: seniorCount },
                { value: 'jugend', label: 'Jugend', count: youthCount },
              ]}
            />
          </div>
        )
      )}

      {icsNotice && (
        <div className="mt-3">
          <Note tone="good" isStatus>
            {icsNotice}
          </Note>
        </div>
      )}

      <div
        id="spielplan-panel"
        role="tabpanel"
        aria-labelledby={`spielplan-panel-${viewMode}`}
        className={`bw-sp-layout ${showSidebarLayout ? 'has-sidebar' : ''}`}
      >
        {showSidebarLayout && (
          <ScheduleStandingsSidebar
            teams={visibleTeams}
            ties={scopedTies}
            standings={standings}
            standingsByTeamId={standingsByTeamId}
            selectedTeam={selectedTeam}
            onSelectTeam={(val) => updateParam('team', val)}
          />
        )}

        <div className="min-w-0">
          {viewMode === 'wochenende' && (
            <WeekendScheduleView
              ties={weekendTies}
              teamsById={teamsById}
              venuesById={venuesById}
              nowMs={nowMs}
            />
          )}

          {viewMode === 'hallen' && (
            <HallDirectoryView
              halls={halls}
              ties={scopedTies}
              teamsById={teamsById}
              isArchivedSeason={isArchivedSeason}
              nowMs={nowMs}
            />
          )}

          {viewMode === 'kalender' && (
            <CalendarScheduleView
              ties={filteredTies}
              teamsById={teamsById}
              venuesById={venuesById}
              seasonId={seasonId}
              listKey={listKey}
              nowMs={nowMs}
            />
          )}

          {viewMode === 'karten' &&
            (filteredTies.length === 0 ? (
              <Empty
                title="Keine Spiele für diese Auswahl"
                action={emptyAction}
              >
                {selectedTeamMeta?.externalUrl &&
                selectedVenue === 'all' &&
                selectedStatus === 'all'
                  ? `Termine und Ergebnisse von ${selectedTeamMeta.shortName} stehen auf der Seite des Verbands.`
                  : 'Mit einem Tipp siehst du wieder alle Spiele dieser Saison.'}
              </Empty>
            ) : (
              <MatchCards
                ties={filteredTies}
                listKey={listKey}
                teamsById={teamsById}
                venuesById={venuesById}
                todayKey={todayKey}
                now={now}
                isArchivedSeason={isArchivedSeason}
                selectedStatus={selectedStatus}
                targetDate={targetDate}
              />
            ))}

          {viewMode === 'liste' &&
            (filteredTies.length === 0 ? (
              <Empty
                title="Keine Spiele für diese Auswahl"
                action={emptyAction}
              >
                {selectedTeamMeta?.externalUrl &&
                selectedVenue === 'all' &&
                selectedStatus === 'all'
                  ? `Termine und Ergebnisse von ${selectedTeamMeta.shortName} stehen auf der Seite des Verbands.`
                  : 'Mit einem Tipp siehst du wieder alle Spiele dieser Saison.'}
              </Empty>
            ) : (
              <MatchRows
                ties={filteredTies}
                listKey={listKey}
                teamsById={teamsById}
                venuesById={venuesById}
                todayKey={todayKey}
                nowMs={nowMs}
                isArchivedSeason={isArchivedSeason}
                selectedStatus={selectedStatus}
                targetDate={targetDate}
                showTeamMark={showTeamMarkInList}
                onOpenComments={setCommentDialogTie}
              />
            ))}
        </div>
      </div>

      {/* Mobile / tablet Standings sheet */}
      <Dialog
        isOpen={tableOpen}
        title={selectedTeamMeta ? `Tabelle ${selectedTeamMeta.shortName}` : 'Tabelle'}
        onClose={() => setTableOpen(false)}
      >
        <ScheduleStandingsContent
          teams={visibleTeams}
          ties={scopedTies}
          standings={standings}
          standingsByTeamId={standingsByTeamId}
          selectedTeam={selectedTeam}
          onSelectTeam={(val) => {
            updateParam('team', val);
          }}
        />
      </Dialog>

      {/* Full turnier.de comments & remarks dialog for Liste view */}
      <Dialog
        isOpen={commentDialogTie !== null}
        title={
          commentDialogTie
            ? `${commentDialogTie.homeTeamName} gegen ${commentDialogTie.awayTeamName}`
            : 'Kommentare'
        }
        onClose={() => setCommentDialogTie(null)}
        isWide
      >
        {commentDialogTie && (
          <TurnierComments
            tieId={commentDialogTie.id}
            tie={commentDialogTie}
          />
        )}
      </Dialog>
    </div>
  );
}
