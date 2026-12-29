import { useMemo, useState } from 'react';
import { Button } from '../../design/Button';
import { Switch } from '../../design/Field';
import { nameClass } from '../../design/MatchCard';
import { WinLoss } from '../../design/Score';
import { Empty } from '../../design/States';
import { formatPlayerName } from '../../domain/privacy';
import type {
  PlayerNameMode,
  RankedRosterEntry,
  Team,
  TeamRoster,
  Tie,
} from '../../types/domain';
import { buildPlayerRecordMap, type PlayerRecordSummary } from '../../utils/playerStats';

interface RosterProps {
  roster: TeamRoster | undefined;
  team: Team;
  ties: Tie[];
  nameMode: PlayerNameMode;
  /** Not for Mini teams: they have no order of the ranking list. */
  onOpenPlanner?: () => void;
  onOpenStats: () => void;
}

/** Who may play for this team, in the order of the ranking list. */
export function Roster({
  roster,
  team,
  ties,
  nameMode,
  onOpenPlanner,
  onOpenStats,
}: RosterProps) {
  const [onlyActive, setOnlyActive] = useState(true);
  const records = useMemo(() => buildPlayerRecordMap(ties, team.id), [team.id, ties]);
  const men = roster?.men ?? [];
  const women = roster?.women ?? [];

  if (men.length === 0 && women.length === 0) {
    return (
      <Empty title="Keine Meldeliste">
        Der Verband führt die Meldeliste von {team.shortName} auf einer eigenen Seite.
      </Empty>
    );
  }

  const isYouth = team.category === 'jugend';
  const inactive = [...men, ...women].filter((player) => !player.aktiv).length;
  const visible = (list: RankedRosterEntry[]) =>
    onlyActive ? list.filter((player) => player.aktiv) : list;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {inactive > 0 && (
          <Switch
            label={`Nur aktive Spieler (${inactive} inaktiv)`}
            isOn={onlyActive}
            onChange={setOnlyActive}
          />
        )}
        {onOpenPlanner && <Button onClick={onOpenPlanner}>Aufstellung planen</Button>}
        <Button kind="quiet" onClick={onOpenStats}>
          Zu den Bilanzen
        </Button>
      </div>
      <div className="mt-8 grid items-start gap-x-16 gap-y-12 md:grid-cols-2">
        <Group
          title={isYouth ? 'Jungen' : 'Herren'}
          players={visible(men)}
          records={records}
          nameMode={nameMode}
        />
        <Group
          title={isYouth ? 'Mädchen' : 'Damen'}
          players={visible(women)}
          records={records}
          nameMode={nameMode}
        />
      </div>
    </div>
  );
}

function Group({
  title,
  players,
  records,
  nameMode,
}: {
  title: string;
  players: RankedRosterEntry[];
  records: Map<string, PlayerRecordSummary>;
  nameMode: PlayerNameMode;
}) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="bw-title">
          {title} <span className="font-light">{players.length}</span>
        </h2>
        <abbr title="Siege und Niederlagen" className="bw-small no-underline">
          S–N
        </abbr>
      </div>
      {players.length === 0 ? (
        <p className="mt-3 text-ink-soft">Niemand gemeldet.</p>
      ) : (
        <ol className="bw-roster">
          {players.map((player) => {
            const fullName = player.name || `${player.firstName} ${player.lastName}`;
            const name = formatPlayerName(fullName, nameMode);
            const record = records.get(fullName);
            return (
              <li key={player.id} className={player.aktiv ? undefined : 'is-inactive'}>
                <span className="bw-roster-rank">{player.teamLocalRank}</span>
                <span className="min-w-0">
                  <span className={`block font-semibold ${nameClass(name)}`}>{name}</span>
                  <span className="bw-small block">
                    Rang {player.rangCode}
                    {!player.aktiv && ', inaktiv'}
                    {player.bemerkungen && `, ${player.bemerkungen}`}
                  </span>
                </span>
                {record && record.played > 0 && (
                  <WinLoss wins={record.wins} losses={record.losses} />
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
