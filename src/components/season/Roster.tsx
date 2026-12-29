import { useMemo, useState } from 'react';
import { Button } from '../../design/Button';
import { Switch } from '../../design/Field';
import { glueRank } from '../../design/format';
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
  const otherMen = roster?.fromOtherTeams?.men ?? [];
  const otherWomen = roster?.fromOtherTeams?.women ?? [];

  if (men.length === 0 && women.length === 0) {
    return (
      <Empty title="Keine Meldeliste">
        Der Verband führt die Meldeliste von {team.shortName} auf einer eigenen Seite.
      </Empty>
    );
  }

  const isYouth = team.category === 'jugend';
  const menTitle = isYouth ? 'Jungen' : 'Herren';
  const womenTitle = isYouth ? 'Mädchen' : 'Damen';
  const inactive = [...men, ...women, ...otherMen, ...otherWomen].filter(
    (player) => !player.aktiv,
  ).length;
  const visible = (list: RankedRosterEntry[]) =>
    onlyActive ? list.filter((player) => player.aktiv) : list;
  const hasOthers = otherMen.length + otherWomen.length > 0;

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
          title={menTitle}
          players={visible(men)}
          records={records}
          nameMode={nameMode}
          isOwnTeam
        />
        <Group
          title={womenTitle}
          players={visible(women)}
          records={records}
          nameMode={nameMode}
          isOwnTeam
        />
      </div>

      {hasOthers && (
        <section className="bw-section" aria-labelledby="roster-other-teams-heading">
          <h2 id="roster-other-teams-heading" className="bw-title">
            Spieler aus anderen Mannschaften
          </h2>
          <p className="bw-small mt-1">
            In einem anderen Team gemeldet, aber für dieses Team im Einsatz.
          </p>
          <div className="mt-6 grid items-start gap-x-16 gap-y-12 md:grid-cols-2">
            {otherMen.length > 0 && (
              <Group
                title={menTitle}
                players={visible(otherMen)}
                records={records}
                nameMode={nameMode}
                isOwnTeam={false}
              />
            )}
            {otherWomen.length > 0 && (
              <Group
                title={womenTitle}
                players={visible(otherWomen)}
                records={records}
                nameMode={nameMode}
                isOwnTeam={false}
              />
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function Group({
  title,
  players,
  records,
  nameMode,
  isOwnTeam,
}: {
  title: string;
  players: RankedRosterEntry[];
  records: Map<string, PlayerRecordSummary>;
  nameMode: PlayerNameMode;
  isOwnTeam: boolean;
}) {
  const Heading = isOwnTeam ? 'h2' : 'h3';
  return (
    <section>
      <div className="flex items-baseline justify-between gap-4">
        <Heading className={isOwnTeam ? 'bw-title' : 'bw-lead'}>
          {title} <span className="font-light">{players.length}</span>
        </Heading>
        <abbr title="Siege und Niederlagen" className="bw-small no-underline">
          S–N
        </abbr>
      </div>
      {players.length === 0 ? (
        <p className="mt-3 text-ink-soft">Niemand gemeldet.</p>
      ) : (
        <ol className={`bw-roster ${isOwnTeam ? '' : 'is-other'}`}>
          {players.map((player) => {
            const fullName = player.name || `${player.firstName} ${player.lastName}`;
            const name = formatPlayerName(fullName, nameMode);
            const record = records.get(fullName);
            const details = [
              isOwnTeam ? `Rang ${glueRank(player.rangCode)}` : null,
              !player.aktiv ? 'inaktiv' : null,
              player.bemerkungen || null,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <li key={player.id} className={player.aktiv ? undefined : 'is-inactive'}>
                <span className="bw-roster-rank">
                  {isOwnTeam ? player.teamLocalRank : glueRank(player.rangCode)}
                </span>
                <span className="min-w-0">
                  <span className={`block font-semibold break-words ${nameClass(name)}`}>
                    {name}
                  </span>
                  {details && <span className="bw-small block break-words">{details}</span>}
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
