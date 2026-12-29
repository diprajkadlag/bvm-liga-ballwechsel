import { Fragment, useMemo, useState } from 'react';
import { ButtonAnchor } from '../../design/Button';
import { glueNumber } from '../../design/format';
import { Landing, NetHead } from '../../design/Landing';
import { nameClass } from '../../design/MatchCard';
import type { MatchView } from '../../design/matchView';
import { Score } from '../../design/Score';
import { TeamMark } from '../../design/TeamMark';
import type { StandingsRow, TeamStandings } from '../../types/domain';

interface MatchStandingsProps {
  standings: TeamStandings;
  opponentName: string;
}

/** One quiet sentence explaining what this match means in the group table. */
export function describeTableContext(
  view: MatchView,
  rows: readonly StandingsRow[],
  isArchived: boolean,
): string | null {
  if (view.isPlayed) {
    if (view.state === 'draw') {
      return 'Beide Mannschaften haben dafür 1 Punkt bekommen.';
    }
    const winner = view.state === 'win' ? view.ownName : view.opponentName;
    return `${winner} hat für den Sieg 2 Punkte bekommen.`;
  }
  if (view.state === 'cancelled') {
    return 'Ein abgesagtes Spiel zählt nicht für die Tabelle.';
  }
  if (isArchived) return null;
  const own = rows.find((row) => row.isBvm);
  const opponent = rows.find((row) => row.teamName === view.tie.opponentName);
  if (!own || !opponent || own.played === 0) return null;
  return `${view.ownName} steht auf Platz ${own.rank}, ${glueNumber(opponent.teamName)} auf Platz ${opponent.rank}.`;
}

/**
 * The table of the group for one match. Uses the net-line landings of the
 * Teams page and highlights both teams of this match.
 */
export function MatchStandings({ standings, opponentName }: MatchStandingsProps) {
  const [openName, setOpenName] = useState<string | null>(null);
  const rows = useMemo(() => standings.rows, [standings.rows]);

  return (
    <div>
      <table className="bw-table">
        <caption className="sr-only">Tabelle {standings.division}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-8">
              <span className="sr-only">Platz</span>
            </th>
            <th scope="col">Mannschaft</th>
            <NetHead label="Anteil der gewonnenen Punkte" />
            <th scope="col">Punkte</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const isOpen = openName === row.teamName;
            const isOpponent = !row.isBvm && row.teamName === opponentName;
            const next = rows[index + 1];
            const isLastUp = row.zone === 'promotion' && next?.zone !== 'promotion';
            const isLastSafe = next?.zone === 'relegation' && row.zone !== 'relegation';
            const name = glueNumber(row.teamName);
            const rowClass = row.isBvm
              ? 'is-own'
              : isOpponent
                ? 'is-opponent'
                : undefined;

            return (
              <Fragment key={row.teamName}>
                <tr className={rowClass}>
                  <td className="bw-table-rank">{row.rank}</td>
                  <th scope="row">
                    <span className="flex items-center gap-2.5">
                      <TeamMark clubName={row.teamName} className="bw-table-mark" />
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        className={`bw-table-open ${nameClass(name)}`}
                        onClick={() => setOpenName(isOpen ? null : row.teamName)}
                      >
                        {name}
                      </button>
                    </span>
                  </th>
                  <td className="bw-net-col">
                    <Landing share={pointShare(row)} isOwn={row.isBvm} />
                  </td>
                  <td>
                    <Score
                      home={row.leaguePointsFor}
                      guest={row.leaguePointsAgainst}
                      size="s"
                    />
                  </td>
                </tr>
                {isOpen && (
                  <tr className={rowClass}>
                    <td colSpan={4} className="bw-table-more">
                      <RowDetails row={row} />
                    </td>
                  </tr>
                )}
                {isLastUp && <Zone text="Aufstieg" isAbove />}
                {isLastSafe && <Zone text="Abstieg" />}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      <div className="bw-table-source">
        <span>Rechts vom Netz: mehr Punkte gewonnen als verloren.</span>
        {standings.sourceUrl && (
          <ButtonAnchor
            kind="quiet"
            icon="external"
            href={standings.sourceUrl}
          >
            Zahlen von dbv.turnier.de
          </ButtonAnchor>
        )}
      </div>
    </div>
  );
}

function pointShare(row: StandingsRow): number {
  const all = row.leaguePointsFor + row.leaguePointsAgainst;
  return all === 0 ? 0.5 : row.leaguePointsFor / all;
}

function RowDetails({ row }: { row: StandingsRow }) {
  const facts: [string, string | number][] = [
    ['Spieltage', row.played],
    ['S–U–N', `${row.wins}–${row.draws}–${row.losses}`],
    ['Spiele', `${row.matchesFor}:${row.matchesAgainst}`],
    ['Sätze', `${row.setsFor}:${row.setsAgainst}`],
    ['Bälle', `${row.pointsFor}:${row.pointsAgainst}`],
  ];
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="bw-small">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Zone({ text, isAbove = false }: { text: string; isAbove?: boolean }) {
  return (
    <tr className={isAbove ? 'bw-zone is-above' : 'bw-zone'}>
      <td colSpan={2} />
      <td className="bw-net-col" />
      <td>{text}</td>
    </tr>
  );
}
