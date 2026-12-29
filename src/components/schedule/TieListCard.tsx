import { memo, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { useOfficialComments } from '../../context/OfficialCommentsContext';
import { Flight } from '../../design/Flight';
import { clock, count, dayNumeric, hallName, weekday } from '../../design/format';
import { LiveTag, nameClass } from '../../design/MatchCard';
import { describeTie, type MatchView } from '../../design/matchView';
import { Score } from '../../design/Score';
import { TeamMark } from '../../design/TeamMark';
import { collectTieNotes } from '../../domain/tieNotes';
import { getBerlinDateKey } from '../../domain/timezone';
import type { Team, Tie, Venue } from '../../types/domain';
import { TieNoteBadge } from './TieNoteBadge';

interface TieListCardProps {
  tie: Tie;
  team?: Team;
  venue?: Venue;
  nowMs?: number;
  /** True when the list shows several teams (displays the team plate). */
  showTeamMark?: boolean;
  /** Opens a dialog with full comments and remarks for this tie. */
  onOpenComments?: (tie: Tie) => void;
  /** Optional ref for scroll anchoring when earlier matches open above. */
  itemRef?: RefObject<HTMLElement | null>;
}

const SHORT_WORD: Partial<Record<MatchView['state'], string>> = {
  begun: 'Offen',
  open: 'Offen',
  missing: 'Offen',
  cancelled: 'Abgesagt',
  postponed: 'Verlegt',
};

/**
 * One compact match row on the shared vertical net line of the Liste view.
 * Winner side is bold, losing side lighter; played and coming look clearly distinct.
 */
// `memo`: a list that grows does not draw its first rows again
export const TieListCard = memo(function TieListCard({
  tie,
  team,
  venue,
  nowMs = Date.now(),
  showTeamMark = true,
  onOpenComments,
  itemRef,
}: TieListCardProps) {
  const { withSeasonParam } = useLeagueData();
  const { comments } = useOfficialComments();

  const view = describeTie(tie, team, nowMs);
  const { score, state } = view;
  const displayVenue = tie.venueOverride ?? venue;
  const noteCount =
    collectTieNotes(tie).length + (comments[tie.id]?.length ?? 0);

  const kind = view.isPlayed
    ? 'played'
    : state === 'live'
      ? 'live'
      : state === 'cancelled'
        ? 'cancelled'
        : state === 'open' || state === 'missing'
          ? 'open'
          : 'upcoming';

  const time = clock(tie.scheduledAt);
  const dateText = `${weekday(tie.scheduledAt)} ${dayNumeric(tie.scheduledAt)}`;
  const metaParts = [
    showTeamMark ? dateText : null,
    tie.isHome ? 'Heim' : 'Auswärts',
    view.isPlayed
      ? tie.tieWalkover
        ? view.longWord.toLowerCase()
        : view.word
      : state === 'live'
        ? view.longWord
        : state === 'open' || state === 'missing'
          ? 'Offen'
          : state === 'begun'
            ? `seit ${time}`
            : state === 'upcoming' && displayVenue && !tie.isHome
              ? hallName(displayVenue)
              : null,
  ].filter(Boolean);

  return (
    <li
      ref={itemRef as RefObject<HTMLLIElement | null> | undefined}
      data-schedule-date={getBerlinDateKey(tie.scheduledAt)}
      className="bw-row bw-sp-list-item"
      data-state={state}
      data-kind={kind}
      data-bvm-win={
        view.isPlayed
          ? state === 'win'
            ? 'true'
            : state === 'loss'
              ? 'false'
              : 'draw'
          : undefined
      }
    >
      <Link
        to={withSeasonParam(`/match/${tie.id}`)}
        className="bw-row-link"
        aria-label={view.sentence}
      >
        {showTeamMark && team ? (
          <TeamMark
            team={team}
            isOff={state === 'cancelled'}
            className="bw-row-mark"
          />
        ) : (
          <span className="bw-row-day">
            <span>{weekday(tie.scheduledAt)}</span>
            <b>{dayNumeric(tie.scheduledAt)}</b>
          </span>
        )}
        <span className="min-w-0">
          <span className={`bw-row-name ${nameClass(view.opponentName)}`}>
            {showTeamMark && team && (
              <>
                <span className="bw-sp-list-team">{team.shortName}</span>{' '}
                <span className="bw-at">{tie.isHome ? 'gegen' : 'bei'}</span>{' '}
              </>
            )}
            {view.opponentName}
          </span>
          <span className="bw-row-meta">
            {state === 'live' && (
              <>
                <LiveTag />{' '}
              </>
            )}
            {metaParts.join(', ')}
          </span>
        </span>
        <span className="bw-row-court">
          <Flight flight={view.flight} size="row" hideNet />
        </span>
        <span className="bw-row-score">
          {score ? (
            <Score home={score[0]} guest={score[1]} size="m" />
          ) : state === 'open' || state === 'missing' ? (
            <span
              className="bw-score bw-score-m"
              aria-label="Noch kein Ergebnis"
            >
              <span>–</span>
              <span className="bw-score-sign"> : </span>
              <span>–</span>
            </span>
          ) : state === 'upcoming' ? (
            <span className="bw-sp-time-pill">{time}</span>
          ) : (
            <span className="bw-row-word">{SHORT_WORD[state] ?? time}</span>
          )}
        </span>
      </Link>
      {noteCount > 0 && (
        <div className="bw-sp-list-comment-row">
          {onOpenComments ? (
            <button
              type="button"
              className="bw-sp-list-comment-btn"
              title={count(
                noteCount,
                'Kommentar oder Hinweis',
                'Kommentare und Hinweise',
              )}
              aria-label={`${count(noteCount, 'Kommentar oder Hinweis', 'Kommentare und Hinweise')} anzeigen`}
              onClick={() => onOpenComments(tie)}
            >
              {count(noteCount, 'Kommentar', 'Kommentare')}
            </button>
          ) : (
            <TieNoteBadge tie={tie} />
          )}
        </div>
      )}
    </li>
  );
});
