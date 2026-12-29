import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Team, Venue } from '../types/domain';
import { Flight } from './Flight';
import { clock, dayNumeric, hallName, weekday } from './format';
import { LiveTag, nameClass } from './MatchCard';
import type { MatchView } from './matchView';
import { Score } from './Score';
import { TeamMark } from './TeamMark';

interface MatchRowsProps {
  children: ReactNode;
  /** A list with only cancelled matches has no net. */
  hasNet?: boolean;
  className?: string;
}

/** A list of matches. One net runs through all rows, so the landings compare. */
export function MatchRows({ children, hasNet = true, className = '' }: MatchRowsProps) {
  return <ul className={`bw-rows ${hasNet ? '' : 'has-no-net'} ${className}`}>{children}</ul>;
}

interface MatchRowProps {
  view: MatchView;
  to: string;
  /** Give the team in a list of several teams: its mark takes the place of the day. */
  team?: Team;
  /** With `team`: writes the day into the second line. */
  showDay?: boolean;
  /** Matches to come: the row names the hall when the team plays away. */
  venue?: Venue;
  /** Own second line. Without it: home or away (or the day) and the result as a word. */
  meta?: ReactNode;
}

/**
 * One match in one line, for long lists. The curve says how clear the result
 * is, so the words stay short.
 */
export function MatchRow({ view, to, team, showDay = false, venue, meta }: MatchRowProps) {
  const { tie, score, state } = view;
  const time = clock(tie.scheduledAt);
  const second = [
    team && showDay
      ? `${weekday(tie.scheduledAt)} ${dayNumeric(tie.scheduledAt)}`
      : tie.isHome
        ? 'Heim'
        : 'Auswärts',
    view.isPlayed
      ? tie.tieWalkover
        ? view.longWord.toLowerCase()
        : view.word
      : state === 'live'
        ? view.longWord
        : state === 'begun'
          ? `seit ${time}`
          : state === 'open' || state === 'missing'
            ? 'Offen'
            : state === 'upcoming'
              ? venue && !tie.isHome && hallName(venue)
              : time,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <li className="bw-row" data-state={state}>
      <Link to={to} className="bw-row-link" aria-label={view.sentence}>
        {team ? (
          <TeamMark team={team} isOff={state === 'cancelled'} className="bw-row-mark" />
        ) : (
          <span className="bw-row-day">
            <span>{weekday(tie.scheduledAt)}</span>
            <b>{dayNumeric(tie.scheduledAt)}</b>
          </span>
        )}
        <span className="min-w-0">
          <span className={`bw-row-name ${nameClass(view.opponentName)}`}>
            {view.opponentName}
          </span>
          <span className="bw-row-meta">
            {state === 'live' && (
              <>
                <LiveTag />{' '}
              </>
            )}
            {meta ?? second}
          </span>
        </span>
        <span className="bw-row-court">
          <Flight flight={view.flight} size="row" hideNet />
        </span>
        <span className="bw-row-score">
          {score ? (
            <Score home={score[0]} guest={score[1]} size="m" />
          ) : state === 'open' || state === 'missing' ? (
            <span className="bw-score bw-score-m" aria-label="Noch kein Ergebnis">
              <span>–</span>
              <span className="bw-score-sign"> : </span>
              <span>–</span>
            </span>
          ) : (
            <span className="bw-row-word">{SHORT[state] ?? time}</span>
          )}
        </span>
      </Link>
    </li>
  );
}

/** "gegen Homberger TV 2" at home, "bei Homberger TV 2" away. Only for large names. */
export function OpponentName({
  view,
  className = '',
}: {
  view: MatchView;
  className?: string;
}) {
  return (
    <span className={`${className} ${nameClass(view.opponentName)}`}>
      <span className="bw-at">{view.tie.isHome ? 'gegen' : 'bei'}</span> {view.opponentName}
    </span>
  );
}

const SHORT: Partial<Record<MatchView['state'], string>> = {
  begun: 'Offen',
  open: 'Offen',
  missing: 'Offen',
  cancelled: 'Abgesagt',
  postponed: 'Verlegt',
};
