import { useEffect, useRef, useState } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, ButtonLink } from '../../design/Button';
import { Flight } from '../../design/Flight';
import { clock, count, hallName } from '../../design/format';
import { LiveTag, MatchCourt, MatchMiddle, MatchNames } from '../../design/MatchCard';
import {
  describeDiscipline,
  liveDisciplines,
  type MatchView,
  type Side,
} from '../../design/matchView';
import { buildPublicLiveMatchUrl } from '../../domain/guestLineup';
import { formatPlayerPair } from '../../domain/privacy';
import { evaluateDiscipline } from '../../domain/scoring';
import {
  DISCIPLINE_META,
  getDisciplineOrderForTie,
  type DisciplineMatch,
  type PlayerNameMode,
  type Team,
  type Tie,
  type Venue,
} from '../../types/domain';
import { shareOrCopyLink } from '../../utils/shareLink';

interface LiveMatchProps {
  view: MatchView;
  team: Team | undefined;
  venue: Venue | undefined;
}

/** A match that is running: score, running courts and all disciplines. */
export function LiveMatch({ view, team, venue }: LiveMatchProps) {
  const { clubConfig, seasonId, withSeasonParam } = useLeagueData();
  const [isCopied, setIsCopied] = useState(false);
  const point = useLastPoint(view.tie);
  const { tie } = view;
  const running = liveDisciplines(tie);
  const nameMode = clubConfig?.privacy.playerNameMode ?? 'full';

  const share = async () => {
    const result = await shareOrCopyLink(
      `${view.homeName} gegen ${view.guestName}, live`,
      buildPublicLiveMatchUrl(tie.id, seasonId),
    );
    if (result !== 'copied') return;
    setIsCopied(true);
    window.setTimeout(() => setIsCopied(false), 2500);
  };

  return (
    <article className="bw-livematch" aria-label={view.sentence}>
      <MatchCourt view={view} team={team} size="hero" point={point} />
      <MatchNames view={view} middle={<MatchMiddle view={view} size="xl" />} />
      <p className="bw-match-line">
        <LiveTag /> {view.longWord}
      </p>
      <p className="bw-match-line">
        Seit {clock(tie.scheduledAt)}
        {venue && `, ${hallName(venue)}`}
      </p>

      {running.length > 0 ? (
        <ul className="bw-courts">
          {running.map(({ match }) => (
            <CourtLine key={match.code} match={match} nameMode={nameMode} />
          ))}
        </ul>
      ) : (
        <p className="mt-5">Im Moment ist kein Feld belegt.</p>
      )}

      <Disciplines tie={tie} />

      <div className="mt-5 flex flex-wrap gap-2">
        <ButtonLink kind="main" to={withSeasonParam(`/match/${tie.id}`)}>
          Zum Spielbericht
        </ButtonLink>
        <Button icon={isCopied ? 'check' : 'share'} onClick={() => void share()}>
          {isCopied ? 'Link kopiert' : 'Live-Link teilen'}
        </Button>
      </div>
    </article>
  );
}

/** One running court, as on the score board of the hall: one line per pair. */
function CourtLine({ match, nameMode }: { match: DisciplineMatch; nameMode: PlayerNameMode }) {
  const meta = DISCIPLINE_META[match.code];
  const home = formatPlayerPair(match.homePlayers, nameMode);
  const guest = formatPlayerPair(match.awayPlayers, nameMode);
  const now = match.sets[match.sets.length - 1];
  const spoken = match.sets.map((set) => `${set.home} zu ${set.away}`).join(', ');
  return (
    <li className="bw-courtline">
      <span className="sr-only">
        {meta.fullLabel}
        {match.court ? ` auf Feld ${match.court}` : ''}: {home} gegen {guest}
        {spoken ? `, Sätze ${spoken}` : ''}
      </span>
      <span className="bw-courtline-head" aria-hidden="true">
        <b>{meta.shortLabel}</b>
        {match.court ? <span>Feld {match.court}</span> : null}
      </span>
      <span className="bw-courtline-names" aria-hidden="true">
        <span className={now && now.home > now.away ? 'font-semibold' : ''}>{home}</span>
        <span className={now && now.away > now.home ? 'font-semibold' : ''}>{guest}</span>
      </span>
      <span className="bw-courtline-sets" aria-hidden="true">
        {match.sets.map((set, index) => (
          <span key={index} className={set === now ? 'is-now' : undefined}>
            <span className={set.home > set.away ? 'is-more' : ''}>{set.home}</span>
            <span className={set.away > set.home ? 'is-more' : ''}>{set.away}</span>
          </span>
        ))}
      </span>
    </li>
  );
}

/** All disciplines of the match as small flights over one row of nets. */
export function Disciplines({ tie }: { tie: Tie }) {
  const matches = getDisciplineOrderForTie(tie)
    .map((code) => tie.disciplines.find((d) => d.code === code))
    .filter((d): d is DisciplineMatch => d !== undefined);
  if (matches.length === 0) return null;
  const decided = matches.filter((d) => evaluateDiscipline(d).isDecided).length;
  return (
    <ol
      className="bw-disciplines"
      aria-label={`${count(decided, 'Disziplin', 'Disziplinen')} von ${matches.length} beendet`}
    >
      {matches.map((match) => {
        const result = evaluateDiscipline(match);
        const [home, guest] = result.setsWon;
        const isOpen = !result.isDecided && !result.isLive;
        return (
          <li key={match.code}>
            <Flight flight={describeDiscipline(match, tie.isHome)} size="row" />
            <span className="flex justify-between gap-1">
              <span className="whitespace-nowrap">{DISCIPLINE_META[match.code].shortLabel}</span>
              {isOpen ? (
                <span className="sr-only">offen</span>
              ) : (
                <span className="font-semibold text-ink">
                  {home}:{guest}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Who made the last point? The court shows one flight over the net for it. */
function useLastPoint(tie: Tie): { side: Side; count: number } | undefined {
  const [home, guest] = tie.disciplines.reduce(
    (sum, d) =>
      d.sets.reduce(([h, g], set) => [h + set.home, g + set.away] as const, sum),
    [0, 0] as readonly [number, number],
  );
  const before = useRef([home, guest] as const);
  const [point, setPoint] = useState<{ side: Side; count: number }>();
  useEffect(() => {
    const [homeBefore, guestBefore] = before.current;
    before.current = [home, guest];
    if (home <= homeBefore && guest <= guestBefore) return;
    const side: Side = home - homeBefore >= guest - guestBefore ? 'home' : 'guest';
    setPoint((last) => ({ side, count: (last?.count ?? 0) + 1 }));
  }, [guest, home]);
  return point;
}
