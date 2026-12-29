import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PlayerStats } from '../components/season/PlayerStats';
import { TeamList } from '../components/season/TeamList';
import { TeamPicker } from '../components/season/TeamPicker';
import { TeamView, type TeamTab } from '../components/season/TeamView';
import { useLeagueData } from '../context/LeagueDataContext';
import { Chips } from '../design/Choice';
import { Empty, LoadError, Loading } from '../design/States';
import { useNow } from '../design/useNow';
import { sortTeamsCanonical, type CategoryFilter } from '../types/domain';

const TABS: readonly string[] = [
  'overview',
  'spielplan',
  'tabelle',
  'bilanzen',
  'meldeliste',
  'planer',
] satisfies TeamTab[];

/**
 * Start page. With a chosen team ("Mein Team") it opens this team at once,
 * without one it shows all teams.
 *
 *   team = id of a team, or "all" together with tab=bilanzen
 *   tab  = overview, spielplan, tabelle, bilanzen, meldeliste, planer
 *   cat  = all, senioren, jugend
 */
export function TeamsPage() {
  const {
    loading,
    error,
    reload,
    clubConfig,
    currentSeason,
    myTeamId,
    myTeam,
    setMyTeamId,
    teams,
    teamsById,
    ties,
    standingsByTeamId,
  } = useLeagueData();
  const [params, setParams] = useSearchParams();
  const now = useNow();

  const hasYouth = clubConfig?.enableYouthCategory ?? false;
  const rawCategory = params.get('cat');
  const category: CategoryFilter = !hasYouth
    ? 'senioren'
    : rawCategory === 'senioren' || rawCategory === 'jugend'
      ? rawCategory
      : 'all';
  const visible = useMemo(
    () =>
      sortTeamsCanonical(teams).filter((team) => hasYouth || team.category === 'senioren'),
    [hasYouth, teams],
  );
  const inCategory = visible.filter(
    (team) => category === 'all' || team.category === category,
  );

  const rawTab = params.get('tab') ?? '';
  const tab = (TABS.includes(rawTab) ? rawTab : 'overview') as TeamTab;
  const teamParam = params.get('team');
  const asked = visible.find((team) => team.id === teamParam);
  const mine = inCategory.find((team) => team.id === myTeam?.id);
  // A deep link such as ?tab=tabelle without a team opens my team, or the
  // first team with a table
  const fallback =
    mine ??
    inCategory.find((team) => (standingsByTeamId.get(team.id)?.rows.length ?? 0) > 0) ??
    inCategory[0];
  const wantsList = params.has('cat') || rawTab === 'overview' || !mine;
  const showsEverybody = teamParam === 'all' && tab === 'bilanzen';
  const team = showsEverybody
    ? undefined
    : (asked ?? (tab !== 'overview' ? fallback : wantsList ? undefined : mine));

  const update = (change: Record<string, string | null>, isNewPage = false) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(change)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: !isNewPage });
  };
  const openTeam = (teamId: string) =>
    update({ team: teamId, cat: null, tab: team ? tab : null }, !team);
  const openList = () => update({ team: null, tab: null, cat: 'all' }, true);

  if (loading) return <Loading text="Mannschaften werden geladen" />;
  if (error) return <LoadError message={error} onRetry={() => void reload()} />;
  if (visible.length === 0) {
    return (
      <Empty title="Noch keine Mannschaften">
        Für {currentSeason.label} sind keine Mannschaften hinterlegt.
      </Empty>
    );
  }

  const picker = (
    <TeamPicker
      teams={visible}
      value={team?.id ?? null}
      hasAll
      myTeamId={myTeamId}
      onChange={(id) => (id ? openTeam(id) : openList())}
    />
  );

  if (team) {
    return (
      <div className="pt-3">
        {picker}
        <TeamView
          team={team}
          tab={tab}
          onTab={(value) =>
            update({ team: team.id, cat: null, tab: value === 'overview' ? null : value })
          }
          onMine={(isMine) => {
            // The address keeps the team, so the page stays when the star goes away
            update({ team: team.id, cat: null });
            setMyTeamId(isMine ? team.id : null);
          }}
          now={now}
        />
      </div>
    );
  }

  if (showsEverybody) {
    return (
      <div className="pt-3">
        {picker}
        <h1 className="bw-display mt-6 mb-6">Alle Bilanzen</h1>
        <PlayerStats
          ties={ties.filter((tie) => category === 'all' || tie.category === category)}
          teamId="all"
          teamsById={teamsById}
          nameMode={clubConfig?.privacy.playerNameMode ?? 'full'}
        />
      </div>
    );
  }

  const groups = [
    { title: 'Senioren', list: inCategory.filter((item) => item.category === 'senioren') },
    { title: 'Jugend', list: inCategory.filter((item) => item.category === 'jugend') },
  ].filter((group) => group.list.length > 0);
  const countOf = (value: CategoryFilter) =>
    visible.filter((item) => value === 'all' || item.category === value).length;

  return (
    <div className="pt-6 md:pt-10">
      <h1 className="bw-display">Mannschaften</h1>
      <p className="mt-3 max-w-[34rem] text-ink-soft">
        {myTeam
          ? 'Tippe auf eine Mannschaft für Spiele, Tabelle und Meldeliste.'
          : 'Tippe auf deine Mannschaft und merke sie dir mit dem Stern. Dann startet die App mit deinem nächsten Spiel.'}
      </p>
      {hasYouth && (
        <Chips
          className="mt-6"
          label="Kategorie wählen"
          value={category}
          onChange={(value) => update({ cat: value, tab: null })}
          options={[
            { value: 'all', label: 'Alle', count: countOf('all') },
            { value: 'senioren', label: 'Senioren', count: countOf('senioren') },
            { value: 'jugend', label: 'Jugend', count: countOf('jugend') },
          ]}
        />
      )}
      <div className={`mt-10 grid items-start gap-x-16 gap-y-12 ${groups.length > 1 ? 'lg:grid-cols-2' : ''}`}>
        {groups.map((group) => (
          <TeamList
            key={group.title}
            title={group.title}
            teams={group.list}
            ties={ties}
            standingsByTeamId={standingsByTeamId}
            myTeamId={myTeamId}
            now={now}
            onChoose={openTeam}
          />
        ))}
      </div>
      <p className="bw-small bw-teamlist-note mt-8">
        Saison: Endet ein Bogen über der Linie, hat BVM gewonnen. Endet er darunter, hat BVM
        verloren. Punkte sind kommende Spiele.
      </p>
    </div>
  );
}
