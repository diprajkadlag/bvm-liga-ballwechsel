import { useMemo, useState } from 'react';
import { Chips } from '../../design/Choice';
import { SelectField } from '../../design/Field';
import { count, signed } from '../../design/format';
import { Landing, NetHead } from '../../design/Landing';
import { nameClass } from '../../design/MatchCard';
import { WinLoss } from '../../design/Score';
import { Empty } from '../../design/States';
import { TeamMark } from '../../design/TeamMark';
import { useIsWide } from '../../design/useIsWide';
import { formatPlayerName } from '../../domain/privacy';
import type { PlayerNameMode, Team, Tie } from '../../types/domain';
import {
  computePlayerStats,
  type PlayerStatCategory,
  type PlayerStatRow,
  type PlayerStatSort,
} from '../../utils/playerStats';

const CATEGORIES: readonly { value: PlayerStatCategory; label: string }[] = [
  { value: 'overall', label: 'Gesamt' },
  { value: 'singles', label: 'Einzel' },
  { value: 'doubles', label: 'Doppel' },
  { value: 'mixed', label: 'Mixed' },
];

interface PlayerStatsProps {
  ties: Tie[];
  /** A team, or "all" for every player of the club. */
  teamId: string | 'all';
  teamsById: Map<string, Team>;
  nameMode: PlayerNameMode;
}

/** Who won how often? The landing point is the share of won matches. */
export function PlayerStats({ ties, teamId, teamsById, nameMode }: PlayerStatsProps) {
  const [category, setCategory] = useState<PlayerStatCategory>('overall');
  const [sortBy, setSortBy] = useState<PlayerStatSort>('winRate');
  const rows = useMemo(
    () => computePlayerStats(ties, { teamId, category, sortBy }),
    [category, sortBy, teamId, ties],
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <Chips
          label="Disziplinen"
          value={category}
          onChange={setCategory}
          options={CATEGORIES}
          className="min-w-0"
        />
        <SelectField
          label="Sortieren"
          isLabelHidden
          className="w-full sm:w-60"
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value as PlayerStatSort)}
        >
          <option value="winRate">Beste Quote zuerst</option>
          <option value="wins">Meiste Siege zuerst</option>
          <option value="played">Meiste Spiele zuerst</option>
        </SelectField>
      </div>
      {rows.length === 0 ? (
        <div className="mt-10">
          <Empty title="Noch keine Ergebnisse in dieser Auswahl">
            Sobald ein Spiel beendet ist, steht hier die Bilanz.
          </Empty>
        </div>
      ) : (
        <>
          <PlayerTable
            rows={rows}
            nameMode={nameMode}
            teamsById={teamId === 'all' ? teamsById : undefined}
          />
          <p className="bw-small mt-4">
            Rechts vom Netz: mehr als die Hälfte der Spiele gewonnen. Bälle aus kampflosen
            Spielen zählen nicht mit.
          </p>
        </>
      )}
    </div>
  );
}

interface PlayerTableProps {
  rows: readonly PlayerStatRow[];
  nameMode: PlayerNameMode;
  /** With it, each player shows the teams he or she played for. */
  teamsById?: Map<string, Team>;
  /** Only the columns of a phone: for half of the page width. */
  isShort?: boolean;
}

export function PlayerTable({ rows, nameMode, teamsById, isShort = false }: PlayerTableProps) {
  const isWide = useIsWide() && !isShort;
  return (
    <table className="bw-table mt-4">
      <caption className="sr-only">Bilanzen der Spielerinnen und Spieler</caption>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <NetHead label="Quote" />
          <th scope="col">
            <abbr title="Siege und Niederlagen" className="no-underline">
              S–N
            </abbr>
          </th>
          {isWide && <th scope="col">Quote</th>}
          {isWide && <th scope="col">Sätze</th>}
          {isWide && <th scope="col">Bälle</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const name = formatPlayerName(row.playerName, nameMode);
          const details = [
            count(row.played, 'Spiel', 'Spiele'),
            row.walkoverCount > 0 ? `${row.walkoverCount} kampflos` : null,
            isWide ? null : `Sätze ${signed(row.setDiff)}`,
          ].filter(Boolean);
          return (
            <tr key={row.playerName}>
              <th scope="row">
                <span className="flex items-center gap-2.5">
                  {teamsById && (
                    <span className="bw-table-marks">
                      {row.teams.map((id) => (
                        <TeamMark key={id} team={teamsById.get(id)} className="bw-table-mark" />
                      ))}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className={`block font-semibold ${nameClass(name)}`}>{name}</span>
                    <span className="bw-small block font-normal">{details.join(', ')}</span>
                  </span>
                </span>
              </th>
              <td className="bw-net-col">
                <Landing share={row.winRate / 100} isOwn />
              </td>
              <td className="bw-table-main">
                <WinLoss wins={row.wins} losses={row.losses} />
                {!isWide && (
                  <span className="bw-small block font-normal tracking-normal">
                    {Math.round(row.winRate)} %
                  </span>
                )}
              </td>
              {isWide && <td>{Math.round(row.winRate)} %</td>}
              {isWide && <td>{signed(row.setDiff)}</td>}
              {isWide && <td>{signed(row.pointDiff)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
