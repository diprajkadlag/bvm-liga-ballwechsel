import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Team, Venue } from '../types/domain';
import { Flight } from './Flight';
import { clock, dayShort, hallName } from './format';
import type { MatchView, Side } from './matchView';
import { Score } from './Score';
import { TeamMark } from './TeamMark';

/** Long names get narrower, not cut. */
export function nameClass(name: string): string {
  return name.length > 16 ? 'bw-fit' : '';
}

interface MatchCardProps {
  view: MatchView;
  team: Team | undefined;
  venue?: Venue;
  to: string;
  /** Show the day too. Leave it out when the page already names the day. */
  showDay?: boolean;
  /** Several matches with the same key prefix draw again on each page. */
  drawPrefix?: string;
}

/**
 * One match on its court: home left, guest right, the score at the net. The
 * same part shows every state. No box: the floor line and the net hold it.
 */
export function MatchCard({
  view,
  team,
  venue,
  to,
  showDay = false,
  drawPrefix = 'card',
}: MatchCardProps) {
  return (
    <article className="bw-match" data-state={view.state}>
      <Link to={to} className="bw-match-link" aria-label={view.sentence}>
        <MatchCourt view={view} team={team} drawKey={`${drawPrefix}-${view.tie.id}`} />
        <MatchNames view={view} middle={<MatchMiddle view={view} showDay={showDay} />} />
        <p className="bw-match-line">
          <MatchLine view={view} venue={venue} showDay={showDay} />
        </p>
      </Link>
    </article>
  );
}

interface MatchCourtProps {
  view: MatchView;
  team: Team | undefined;
  size?: 'card' | 'hero';
  drawKey?: string;
  /** The last point of a live match. A new count sends the shuttle over the net. */
  point?: { side: Side; count: number };
  /** Trim empty sky on cancelled or upcoming cards in dense lists. */
  isCompact?: boolean;
}

/** The court with both teams on their base line and the flight between them. */
export function MatchCourt({
  view,
  team,
  size = 'card',
  drawKey,
  point,
  isCompact = false,
}: MatchCourtProps) {
  const shared = { isOff: view.state === 'cancelled', className: 'bw-end' };
  const own = <TeamMark team={team} clubName={view.ownName} {...shared} />;
  const opponent = <TeamMark clubName={view.opponentName} {...shared} />;
  return (
    <div className={`bw-court bw-court-${size}`}>
      <Flight
        flight={view.flight}
        size={size}
        drawKey={drawKey}
        point={point}
        isCompact={isCompact || view.state === 'cancelled'}
      />
      {view.tie.isHome ? own : opponent}
      {view.tie.isHome ? opponent : own}
    </div>
  );
}

interface MatchNamesProps {
  view: MatchView;
  middle: ReactNode;
}

export function MatchNames({ view, middle }: MatchNamesProps) {
  const strength = (side: Side) => (view.leader === side ? 'is-strong' : '');
  return (
    <div className="bw-names">
      <span className={`bw-name ${strength('home')} ${nameClass(view.homeName)}`}>
        {view.homeName}
      </span>
      <span className="bw-middle">{middle}</span>
      <span className={`bw-name ${strength('guest')} ${nameClass(view.guestName)}`}>
        {view.guestName}
      </span>
    </div>
  );
}

/** What stands at the net: the score, or the time of a match without a score. */
export function MatchMiddle({
  view,
  showDay = false,
  size = 'l',
}: {
  view: MatchView;
  showDay?: boolean;
  size?: 'l' | 'xl';
}) {
  if (view.score) {
    return <Score home={view.score[0]} guest={view.score[1]} size={size} />;
  }
  if (view.state === 'open' || view.state === 'missing') {
    return (
      <span className={`bw-score bw-score-${size}`} aria-label="Noch kein Ergebnis">
        <span>–</span>
        <span className="bw-score-sign"> : </span>
        <span>–</span>
      </span>
    );
  }
  if (view.state === 'upcoming') {
    return (
      <span className="bw-when">
        {showDay && <span>{dayShort(view.tie.scheduledAt)}</span>}
        <span>{clock(view.tie.scheduledAt)}</span>
      </span>
    );
  }
  return <span className="bw-when">{view.word}</span>;
}

/** The quiet line below: what a person needs to know for this state. */
export function MatchLine({
  view,
  venue,
  showDay = false,
}: {
  view: MatchView;
  venue?: Venue;
  showDay?: boolean;
}) {
  const { tie, state } = view;
  const time = clock(tie.scheduledAt);
  const when = showDay ? `${dayShort(tie.scheduledAt)}, ${time}` : time;
  switch (state) {
    case 'live': {
      const running = tie.disciplines.filter((d) => d.outcome === 'live').length;
      return (
        <>
          <LiveTag />{' '}
          {running === 0
            ? `seit ${time}`
            : running === 1
              ? '1 Spiel auf dem Feld'
              : `${running} Spiele auf dem Feld`}
        </>
      );
    }
    case 'begun':
      return <>seit {time}, noch kein Stand</>;
    case 'upcoming':
      return <>{venue ? hallName(venue) : 'Halle noch offen'}</>;
    case 'open':
    case 'missing':
      return <>gespielt {showDay ? when : `um ${time}`}</>;
    case 'postponed':
      return <>war geplant für {when}</>;
    case 'cancelled':
      return <>war geplant für {when}</>;
    default:
      return (
        <>
          {view.word}, {when}
        </>
      );
  }
}

export function LiveTag() {
  return <span className="bw-live">Live</span>;
}
