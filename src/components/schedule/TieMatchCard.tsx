import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeagueData } from '../../context/LeagueDataContext';
import { useOfficialComments } from '../../context/OfficialCommentsContext';
import { clock, count, dayShort, glueNumber, hallAddress, hallName } from '../../design/format';
import { Icon } from '../../design/Icon';
import { LiveTag, MatchCourt, nameClass } from '../../design/MatchCard';
import { describeTie, type MatchView, type Side } from '../../design/matchView';
import { Score } from '../../design/Score';
import { summarizeTie } from '../../domain/aggregation';
import { formatPlayerPair } from '../../domain/privacy';
import { evaluateDiscipline } from '../../domain/scoring';
import { collectTieNotes } from '../../domain/tieNotes';
import { buildGoogleMapsUrl } from '../../domain/timezone';
import {
  DISCIPLINE_META,
  getDisciplineOrderForTie,
  type DisciplineMatch,
  type PlayerNameMode,
  type Team,
  type Tie,
  type Venue,
} from '../../types/domain';
import { buildSingleTieIcs, downloadIcsFile } from '../../utils/icsExport';
import { TurnierComments } from './TurnierComments';

interface TieMatchCardProps {
  tie: Tie;
  team?: Team;
  venue?: Venue;
  nowMs?: number;
  /** Show the day inside the net area when the surrounding heading does not name it. */
  showDay?: boolean;
}

type CardKind = 'played' | 'live' | 'upcoming' | 'open' | 'cancelled';

function kindOf(view: MatchView): CardKind {
  if (view.isPlayed) return 'played';
  if (view.state === 'live') return 'live';
  if (view.state === 'cancelled') return 'cancelled';
  if (view.state === 'open' || view.state === 'missing') return 'open';
  return 'upcoming';
}

function teamNameClass(name: string): string {
  const base = nameClass(name);
  return /\S{11,}/.test(name) ? `${base} is-longword`.trim() : base;
}

/**
 * One match in the Karten and Kalender views: flight curve over the net line,
 * bold winner and lighter loser, venue, route, calendar export, expandable
 * discipline details and full turnier.de comments.
 */
// `memo`: a list that grows does not draw its first cards again
export const TieMatchCard = memo(function TieMatchCard({
  tie,
  team,
  venue,
  nowMs = Date.now(),
  showDay = false,
}: TieMatchCardProps) {
  const { clubConfig, seasonId, myTeamId, withSeasonParam } = useLeagueData();
  const { comments } = useOfficialComments();
  const [expanded, setExpanded] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);

  const view = describeTie(tie, team, nowMs);
  const summary = summarizeTie(tie);
  const kind = kindOf(view);
  const displayVenue = tie.venueOverride ?? venue;
  const isMyTeam = Boolean(myTeamId && tie.teamId === myTeamId);
  const isUpcoming = view.state === 'upcoming' || view.state === 'postponed';
  const playerNameMode: PlayerNameMode =
    clubConfig?.privacy.playerNameMode ?? 'full';

  const notes = collectTieNotes(tie);
  const commentCount = comments[tie.id]?.length ?? 0;

  const hasDisciplineDetails = tie.disciplines.some(
    (d) =>
      d.sets.length > 0 ||
      d.outcome !== 'pending' ||
      d.homePlayers.some((p) => p.trim()) ||
      d.awayPlayers.some((p) => p.trim()),
  );

  const handleDownloadIcs = () => {
    const ics = buildSingleTieIcs({
      tie,
      team,
      venue: displayVenue,
      seasonId,
    });
    downloadIcsFile(`bvm-liga-${tie.id}.ics`, ics);
  };

  const venueShort = displayVenue
    ? `${hallName(displayVenue)}${displayVenue.city ? `, ${displayVenue.city}` : ''}`
    : 'Halle noch offen';

  const time = clock(tie.scheduledAt);
  const when = showDay ? `${dayShort(tie.scheduledAt)}, ${time}` : time;
  const strength = (side: Side) => (view.leader === side ? 'is-strong' : '');

  return (
    <article
      className="bw-sp-card"
      data-kind={kind}
      data-state={view.state}
    >
      <div className="bw-sp-card-top">
        <span className="min-w-0">
          {team ? (
            <>
              {glueNumber(team.division)}, {tie.matchday}. Spieltag
            </>
          ) : (
            <>{tie.matchday}. Spieltag</>
          )}
        </span>
        {isMyTeam && (
          <span className="bw-sp-card-mine">
            <Icon name="star" size={14} isFilled />
            <span>Mein Team</span>
          </span>
        )}
      </div>

      <Link
        to={withSeasonParam(`/match/${tie.id}`)}
        className="bw-match-link"
        aria-label={view.sentence}
      >
        <MatchCourt view={view} team={team} drawKey={`sp-${tie.id}`} />
        <div className="bw-names">
          <span
            className={`bw-name ${strength('home')} ${teamNameClass(view.homeName)}`}
          >
            {view.homeName}
          </span>
          <span className="bw-middle">
            {view.score ? (
              <Score home={view.score[0]} guest={view.score[1]} size="l" />
            ) : view.state === 'open' || view.state === 'missing' ? (
              <span
                className="bw-score bw-score-l"
                aria-label="Noch kein Ergebnis"
              >
                <span>–</span>
                <span className="bw-score-sign"> : </span>
                <span>–</span>
              </span>
            ) : view.state === 'upcoming' ? (
              <span className="bw-sp-time-pill">
                {showDay ? `${dayShort(tie.scheduledAt)} ` : ''}
                {time}
              </span>
            ) : (
              <span className="bw-when">{view.word}</span>
            )}
          </span>
          <span
            className={`bw-name ${strength('guest')} ${teamNameClass(view.guestName)}`}
          >
            {view.guestName}
          </span>
        </div>
      </Link>

      <p className="bw-sp-card-facts">
        {view.state === 'live' && (
          <>
            <LiveTag /> <strong>{view.longWord}</strong>, seit {time}
            {displayVenue ? `, ${hallName(displayVenue)}` : ''}
          </>
        )}
        {view.isPlayed && (
          <>
            <strong>{view.longWord}</strong>, {when}
            {!summary.usesHeadlineFallback && (
              <>
                <br />
                Sätze {summary.homeSets}:{summary.awaySets}, Bälle{' '}
                {summary.homePoints}:{summary.awayPoints}
              </>
            )}
            {summary.usesHeadlineFallback && (
              <>
                <br />
                Offizielles Endergebnis
              </>
            )}
          </>
        )}
        {view.state === 'upcoming' && (
          <>
            <strong>{tie.isHome ? 'Heimspiel' : 'Auswärts'}</strong>,{' '}
            {venueShort}
          </>
        )}
        {view.state === 'postponed' && (
          <>
            <strong>Verlegt</strong>, war geplant für {when}, {venueShort}
          </>
        )}
        {view.state === 'begun' && (
          <>
            Hat um {time} begonnen, noch kein Stand, {venueShort}
          </>
        )}
        {(view.state === 'open' || view.state === 'missing') && (
          <>
            <strong>Offen</strong>, gespielt {when}
          </>
        )}
        {view.state === 'cancelled' && (
          <>
            <strong>Abgesagt</strong>, war geplant für {when}
          </>
        )}
      </p>

      {notes.length > 0 && (
        <div className="bw-sp-remark">
          {notes.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}

      <div className="bw-sp-card-actions">
        {commentCount > 0 && (
          <button
            type="button"
            className="bw-sp-card-act"
            aria-expanded={commentsOpen}
            aria-label={`${count(commentCount, 'Kommentar', 'Kommentare')} auf turnier.de`}
            onClick={() => setCommentsOpen((prev) => !prev)}
          >
            <Icon name="info" size={16} />
            <span>{count(commentCount, 'Kommentar', 'Kommentare')}</span>
          </button>
        )}

        <button
          type="button"
          className="bw-sp-card-act"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
        >
          <span>{expanded ? 'Weniger' : 'Details'}</span>
        </button>

        {isUpcoming && displayVenue && (
          <a
            href={buildGoogleMapsUrl(displayVenue)}
            target="_blank"
            rel="noopener noreferrer"
            className="bw-sp-card-act"
          >
            <Icon name="route" size={16} />
            <span>Route</span>
          </a>
        )}

        {isUpcoming && (
          <button
            type="button"
            className="bw-sp-card-act"
            onClick={handleDownloadIcs}
          >
            <Icon name="calendarAdd" size={16} />
            <span>Kalender</span>
          </button>
        )}
      </div>

      {expanded && (
        <div className="bw-sp-details">
          {hasDisciplineDetails ? (
            <DisciplinePreview
              tie={tie}
              team={team}
              playerNameMode={playerNameMode}
            />
          ) : (
            <div className="bw-small">
              <p className="font-semibold text-ink">
                {displayVenue ? hallName(displayVenue) : 'Halle noch offen'}
              </p>
              {displayVenue && <p>{hallAddress(displayVenue)}</p>}
              {displayVenue?.notes && (
                <p className="mt-1">{displayVenue.notes}</p>
              )}
            </div>
          )}
        </div>
      )}

      {commentsOpen && commentCount > 0 && <TurnierComments tieId={tie.id} />}
    </article>
  );
});

function DisciplinePreview({
  tie,
  team,
  playerNameMode,
}: {
  tie: Tie;
  team: Team | undefined;
  playerNameMode: PlayerNameMode;
}) {
  const order = getDisciplineOrderForTie(tie, team?.scoringFormat);
  const items = order
    .map((code) => tie.disciplines.find((d) => d.code === code))
    .filter((d): d is DisciplineMatch => d !== undefined);

  return (
    <ol className="bw-sp-disc-list">
      {items.map((disc) => {
        const ev = evaluateDiscipline(disc);
        const emptyText = ev.isDecided ? '–' : 'Offen';
        const homeNames = formatPlayerPair(
          disc.homePlayers,
          playerNameMode,
          emptyText,
        );
        const awayNames = formatPlayerPair(
          disc.awayPlayers,
          playerNameMode,
          emptyText,
        );
        return (
          <li key={disc.code} className="bw-sp-disc-row">
            <span className="bw-sp-disc-code">
              {DISCIPLINE_META[disc.code].shortLabel}
            </span>
            <span className="bw-sp-disc-players">
              <span
                className={
                  ev.winner === 'home'
                    ? 'is-win'
                    : ev.winner === 'away'
                      ? 'is-lose'
                      : undefined
                }
              >
                {homeNames}
              </span>
              <span
                className={
                  ev.winner === 'away'
                    ? 'is-win'
                    : ev.winner === 'home'
                      ? 'is-lose'
                      : undefined
                }
              >
                {awayNames}
              </span>
            </span>
            <span className="bw-sp-disc-sets">
              {disc.sets.length > 0 ? (
                disc.sets.map((s, idx) => (
                  <span key={idx} className="bw-sp-set">
                    <span className={s.home > s.away ? 'is-more' : undefined}>
                      {s.home}
                    </span>
                    :
                    <span className={s.away > s.home ? 'is-more' : undefined}>
                      {s.away}
                    </span>
                  </span>
                ))
              ) : (
                <span className="bw-sp-set">
                  {ev.displaySets.join(', ') || 'offen'}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
