import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, ButtonAnchor } from '../../design/Button';
import { TextField } from '../../design/Field';
import {
  clock,
  count,
  dayShort,
  hallAddress,
  hallName,
} from '../../design/format';
import { nameClass } from '../../design/MatchCard';
import { describeTie } from '../../design/matchView';
import { Score } from '../../design/Score';
import { Empty } from '../../design/States';
import { TeamMark } from '../../design/TeamMark';
import { isCurrentOrAhead } from '../../domain/tieStatus';
import { buildGoogleMapsUrl } from '../../domain/timezone';
import type { Hall, Team, Tie } from '../../types/domain';
import { copyText } from '../../utils/shareLink';
import { useGrowingCount } from './useGrowingCount';

interface HallDirectoryViewProps {
  halls: Hall[];
  ties: Tie[];
  teamsById: Map<string, Team>;
  isArchivedSeason: boolean;
  nowMs?: number;
}

/**
 * All sports halls of the season: home halls, away halls with a match, and then
 * the halls without a match. Each group is sorted by city. A hall has its
 * address, the route, a copy button and its coming (or all) matches.
 */
export function HallDirectoryView({
  halls,
  ties,
  teamsById,
  isArchivedSeason,
  nowMs = Date.now(),
}: HallDirectoryViewProps) {
  const { withSeasonParam } = useLeagueData();
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedHallIds, setExpandedHallIds] = useState<Set<string>>(
    () => new Set(),
  );

  const filteredHalls = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...halls]
      .filter((h) => {
        if (!q) return true;
        const haystack = [
          hallName(h),
          h.name,
          h.clubAffiliation ?? '',
          h.street,
          h.postalCode,
          h.city,
          h.notes ?? '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        if (Boolean(a.isHomeHall) !== Boolean(b.isHomeHall)) {
          return a.isHomeHall ? -1 : 1;
        }
        const cityCmp = a.city.localeCompare(b.city, 'de');
        if (cityCmp !== 0) return cityCmp;
        return hallName(a).localeCompare(hallName(b), 'de');
      });
  }, [halls, query]);

  const homeHalls = useMemo(
    () => filteredHalls.filter((h) => h.isHomeHall),
    [filteredHalls],
  );
  const tiesByHallId = useMemo(() => {
    const map = new Map<string, Tie[]>();
    const relevant = [...ties]
      .filter((t) =>
        isArchivedSeason ? t.status !== 'cancelled' : isCurrentOrAhead(t, nowMs),
      )
      .sort(
        (a, b) =>
          new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
      );
    for (const tie of relevant) {
      const id = tie.venueOverride?.id ?? tie.venueId;
      const list = map.get(id);
      if (list) list.push(tie);
      else map.set(id, [tie]);
    }
    return map;
  }, [ties, isArchivedSeason, nowMs]);

  const { awayHalls, usedCount } = useMemo(() => {
    const away = filteredHalls.filter((h) => !h.isHomeHall);
    const used = away.filter((h) => tiesByHallId.has(h.id));
    const quiet = away.filter((h) => !tiesByHallId.has(h.id));
    return { awayHalls: [...used, ...quiet], usedCount: used.length };
  }, [filteredHalls, tiesByHallId]);

  const handleCopyAddress = async (hall: Hall) => {
    const text = [
      hallName(hall),
      hall.street,
      `${hall.postalCode} ${hall.city}`.trim(),
    ]
      .filter(Boolean)
      .join(', ');
    if (!(await copyText(text, 'Adresse kopieren:'))) return;
    setCopiedId(hall.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === hall.id ? null : prev));
    }, 2000);
  };

  const toggleHallMatches = (hallId: string) => {
    setExpandedHallIds((prev) => {
      const next = new Set(prev);
      if (next.has(hallId)) next.delete(hallId);
      else next.add(hallId);
      return next;
    });
  };

  const renderHall = (hall: Hall) => {
    const hallTies = tiesByHallId.get(hall.id) ?? [];
    const isCopied = copiedId === hall.id;
    const isExpanded = expandedHallIds.has(hall.id);
    const visibleTies = isExpanded ? hallTies : hallTies.slice(0, 3);
    const title = hallName(hall);
    const addressLine = title.includes(hall.street)
      ? `${hall.postalCode} ${hall.city}`.trim()
      : hallAddress(hall);
    const meta = [
      hall.clubAffiliation,
      hall.courtCount ? `${hall.courtCount} Felder` : null,
    ]
      .filter(Boolean)
      .join(', ');

    return (
      <article
        key={hall.id}
        className={`bw-sp-hall ${hall.isHomeHall ? 'is-home' : ''}`}
      >
        <div className="bw-sp-hall-head">
          <h3 className="bw-sp-hall-name">{title}</h3>
          <span className="bw-sp-hall-count">
            {hallTies.length === 0
              ? isArchivedSeason
                ? 'Kein Spiel'
                : 'Kein kommendes Spiel'
              : count(
                  hallTies.length,
                  isArchivedSeason ? 'Spiel' : 'kommendes Spiel',
                  isArchivedSeason ? 'Spiele' : 'kommende Spiele',
                )}
          </span>
        </div>

        {meta && <p className="bw-sp-hall-meta">{meta}</p>}
        <address className="bw-sp-hall-addr">{addressLine}</address>
        {hall.notes && <p className="bw-small mt-2">{hall.notes}</p>}

        <div className="bw-sp-hall-actions">
          <ButtonAnchor
            kind={hall.isHomeHall ? 'main' : 'plain'}
            icon="route"
            href={buildGoogleMapsUrl(hall)}
          >
            Route
          </ButtonAnchor>
          <Button
            icon={isCopied ? 'check' : 'copy'}
            onClick={() => void handleCopyAddress(hall)}
          >
            {isCopied ? 'Kopiert' : 'Adresse kopieren'}
          </Button>
        </div>

        {hallTies.length > 0 && (
          <div className="bw-sp-hall-matches">
            <p className="bw-small mb-1">
              {isArchivedSeason
                ? 'Spiele in dieser Saison'
                : 'Nächste Spiele in dieser Halle'}
            </p>
            <ul>
              {visibleTies.map((tie) => {
                const team = teamsById.get(tie.teamId);
                const view = describeTie(tie, team, nowMs);
                return (
                  <li key={tie.id}>
                    <Link
                      to={withSeasonParam(`/match/${tie.id}`)}
                      className="bw-sp-hall-row"
                    >
                      <TeamMark team={team} />
                      <span className="min-w-0">
                        <span
                          className={`bw-sp-hall-opp block font-semibold leading-tight ${nameClass(view.opponentName)}`}
                        >
                          <span className="bw-at">
                            {tie.isHome ? 'gegen' : 'bei'}
                          </span>{' '}
                          {view.opponentName}
                        </span>
                      </span>
                      <span className="bw-sp-hall-right">
                        {view.score ? (
                          <Score
                            home={view.score[0]}
                            guest={view.score[1]}
                            size="s"
                          />
                        ) : view.state === 'open' || view.state === 'missing' ? (
                          <span
                            className="bw-score bw-score-s"
                            aria-label="Noch kein Ergebnis"
                          >
                            <span>–</span>
                            <span className="bw-score-sign"> : </span>
                            <span>–</span>
                          </span>
                        ) : view.state === 'postponed' ? (
                          <span className="bw-row-word">Verlegt</span>
                        ) : null}
                        <span className="bw-sp-hall-date">
                          {dayShort(tie.scheduledAt)}, {clock(tie.scheduledAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {hallTies.length > 3 && (
              <Button
                kind="quiet"
                onClick={() => toggleHallMatches(hall.id)}
              >
                {isExpanded
                  ? 'Weniger anzeigen'
                  : `${count(hallTies.length - 3, 'weiteres Spiel', 'weitere Spiele')} anzeigen`}
              </Button>
            )}
          </div>
        )}
      </article>
    );
  };

  const {
    count: awayCount,
    hasMore: hasMoreHalls,
    loadMore: loadMoreHalls,
    sentinelRef: hallSentinelRef,
  } = useGrowingCount(
    awayHalls.length,
    `${isArchivedSeason}-${query}`,
    window.innerWidth >= 768 ? 160 : 280,
    { initial: 16, step: 16 },
  );
  const visibleAwayHalls = awayHalls.slice(0, awayCount);

  return (
    <div>
      <div className="bw-sp-hall-search">
        <TextField
          label="Halle oder Ort suchen"
          isLabelHidden
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
          placeholder="Halle, Verein oder Stadt"
        />
      </div>

      {filteredHalls.length === 0 ? (
        <div className="mt-8">
          <Empty
            title={`Keine Halle für „${query}“`}
            action={
              <Button kind="main" onClick={() => setQuery('')}>
                Suche leeren
              </Button>
            }
          >
            Prüfe die Schreibweise oder suche nach einer Stadt.
          </Empty>
        </div>
      ) : (
        <div className="mt-6">
          {homeHalls.length > 0 && (
            <section className="bw-sp-hall-section">
              <h2 className="bw-title">
                Heimhallen <span className="font-light">{homeHalls.length}</span>
              </h2>
              <div className="bw-sp-hall-grid">{homeHalls.map(renderHall)}</div>
            </section>
          )}

          {usedCount > 0 && (
            <section className="bw-sp-hall-section">
              <h2 className="bw-title">
                Auswärtshallen <span className="font-light">{usedCount}</span>
              </h2>
              <div className="bw-sp-hall-grid">
                {visibleAwayHalls.slice(0, usedCount).map(renderHall)}
              </div>
            </section>
          )}

          {visibleAwayHalls.length > usedCount && (
            <section className="bw-sp-hall-section">
              <h2 className="bw-title">
                Weitere Hallen{' '}
                <span className="font-light">{awayHalls.length - usedCount}</span>
              </h2>
              <div className="bw-sp-hall-grid">
                {visibleAwayHalls.slice(usedCount).map(renderHall)}
              </div>
            </section>
          )}

          {hasMoreHalls && (
            <div ref={hallSentinelRef} className="bw-sp-window-row mt-6">
              <button
                type="button"
                className="bw-sp-window-btn"
                onClick={loadMoreHalls}
              >
                Mehr Hallen anzeigen ({awayHalls.length - awayCount})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
