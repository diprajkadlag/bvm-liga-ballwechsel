import { Fragment, useState } from 'react';
import { ButtonAnchor } from '../../design/Button';
import { Icon } from '../../design/Icon';
import { Landing, NetHead } from '../../design/Landing';
import { nameClass } from '../../design/MatchCard';
import { Score } from '../../design/Score';
import { Empty } from '../../design/States';
import { TeamMark } from '../../design/TeamMark';
import { glueNumber } from '../../design/format';
import { useIsWide } from '../../design/useIsWide';
import type { StandingsRow, Team, TeamStandings } from '../../types/domain';

interface LeagueTableProps {
  standings: TeamStandings | undefined;
  team: Team | undefined;
  /** Shows only the teams next to BVM: a short look for the overview. */
  isShort?: boolean;
}

/**
 * The table of a league. The landing point shows the share of the league
 * points: right of the net means more won than lost.
 */
export function LeagueTable({ standings, team, isShort = false }: LeagueTableProps) {
  const isWide = useIsWide() && !isShort;
  const [openName, setOpenName] = useState<string | null>(null);

  if (!standings || standings.rows.length === 0) {
    return <NoTable team={team} url={standings?.sourceUrl ?? team?.externalUrl} />;
  }

  const all = standings.rows;
  const own = all.findIndex((row) => row.isBvm);
  const first = isShort ? Math.max(0, Math.min(own - 1, all.length - 4)) : 0;
  const rows = isShort ? all.slice(first, first + 4) : all;
  const columns = isWide ? 9 : 4;

  return (
    <table className="bw-table">
      <caption className="sr-only">Tabelle {standings.division}</caption>
      <thead>
        <tr>
          <th scope="col" className="w-8">
            <span className="sr-only">Platz</span>
          </th>
          <th scope="col">Mannschaft</th>
          <NetHead label="Anteil der gewonnenen Punkte" />
          {isWide && <th scope="col">Spieltage</th>}
          {isWide && <th scope="col">S–U–N</th>}
          <th scope="col">Punkte</th>
          {isWide && <th scope="col">Spiele</th>}
          {isWide && <th scope="col">Sätze</th>}
          {isWide && <th scope="col">Bälle</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const isOpen = openName === row.teamName;
          const next = rows[index + 1];
          const isLastUp = row.zone === 'promotion' && next?.zone !== 'promotion';
          const isLastSafe = next?.zone === 'relegation' && row.zone !== 'relegation';
          const name = glueNumber(row.teamName);
          return (
            <Fragment key={row.teamName}>
              <tr className={row.isBvm ? 'is-own' : undefined}>
                <td className="bw-table-rank">{row.rank}</td>
                <th scope="row">
                  <span className="flex items-center gap-2.5">
                    <TeamMark clubName={row.teamName} className="bw-table-mark" />
                    {isWide || isShort ? (
                      <span className={nameClass(name)}>{name}</span>
                    ) : (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        className={`bw-table-open ${nameClass(name)}`}
                        onClick={() => setOpenName(isOpen ? null : row.teamName)}
                      >
                        {name}
                      </button>
                    )}
                  </span>
                </th>
                <td className="bw-net-col">
                  <Landing share={pointShare(row)} isOwn={row.isBvm} />
                </td>
                {isWide && <td>{row.played}</td>}
                {isWide && <td>{record(row)}</td>}
                <td className="bw-table-main">
                  <Score home={row.leaguePointsFor} guest={row.leaguePointsAgainst} size="s" />
                </td>
                {isWide && (
                  <td>
                    {row.matchesFor}:{row.matchesAgainst}
                  </td>
                )}
                {isWide && (
                  <td>
                    {row.setsFor}:{row.setsAgainst}
                  </td>
                )}
                {isWide && (
                  <td>
                    {row.pointsFor}:{row.pointsAgainst}
                  </td>
                )}
              </tr>
              {isOpen && !isWide && !isShort && (
                <tr className={row.isBvm ? 'is-own' : undefined}>
                  <td colSpan={columns} className="bw-table-more">
                    <RowDetails row={row} />
                  </td>
                </tr>
              )}
              {!isShort && isLastUp && <Zone columns={columns} text="Aufstieg" isAbove />}
              {!isShort && isLastSafe && <Zone columns={columns} text="Abstieg" />}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function pointShare(row: StandingsRow): number {
  const all = row.leaguePointsFor + row.leaguePointsAgainst;
  return all === 0 ? 0.5 : row.leaguePointsFor / all;
}

function record(row: StandingsRow): string {
  return `${row.wins}–${row.draws}–${row.losses}`;
}

/** What a phone has no column for. */
function RowDetails({ row }: { row: StandingsRow }) {
  const facts: [string, string | number][] = [
    ['Spieltage', row.played],
    ['S–U–N', record(row)],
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

/** The line between two zones. The word stands on the side that it is about. */
function Zone({
  columns,
  text,
  isAbove = false,
}: {
  columns: number;
  text: string;
  isAbove?: boolean;
}) {
  return (
    <tr className={isAbove ? 'bw-zone is-above' : 'bw-zone'}>
      <td colSpan={2} />
      <td className="bw-net-col" />
      <td colSpan={columns - 3}>{text}</td>
    </tr>
  );
}

function NoTable({ team, url }: { team: Team | undefined; url: string | undefined }) {
  return (
    <Empty
      title="Hier gibt es keine Tabelle"
      action={
        url && (
          <ButtonAnchor kind="main" icon="external" href={url}>
            Tabelle bei dbv.turnier.de
          </ButtonAnchor>
        )
      }
    >
      Der Verband zeigt die Tabelle {team ? `der ${team.division}` : 'dieser Liga'} auf einer
      eigenen Seite.
    </Empty>
  );
}

/** Where the numbers come from. Stands below the full table. */
export function TableSource({ standings }: { standings: TeamStandings }) {
  return (
    <p className="bw-small mt-4">
      Rechts vom Netz: mehr Punkte gewonnen als verloren.{' '}
      {standings.sourceUrl && (
        <a
          href={standings.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="bw-link"
        >
          Zahlen von dbv.turnier.de
          <Icon name="external" size={16} className="ml-1 inline align-[-0.15em]" />
        </a>
      )}
    </p>
  );
}
