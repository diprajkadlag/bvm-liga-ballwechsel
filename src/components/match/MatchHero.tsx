import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../design/Button';
import { Flight } from '../../design/Flight';
import {
  clock,
  count,
  dayLong,
  dayShort,
  daysUntil,
  glueNumber,
  hallName,
  until,
} from '../../design/format';
import { Icon } from '../../design/Icon';
import { LiveTag, nameClass } from '../../design/MatchCard';
import type { MatchView, Side } from '../../design/matchView';
import { Score } from '../../design/Score';
import { TeamMark } from '../../design/TeamMark';
import type { DisciplineCode, Hall, Team, TieSummary } from '../../types/domain';
import type { DisciplineView } from './disciplineView';
import { MatchVenue } from './MatchVenue';
import { hasFlights, ResultCourt } from './ResultCourt';

interface MatchHeroProps {
  view: MatchView;
  summary: TieSummary;
  team: Team | undefined;
  hall: Hall | undefined;
  disciplineViews: readonly DisciplineView[];
  disciplineCount: number;
  activeCode: DisciplineCode | null;
  lastPoint?: { side: Side; count: number };
  now: Date;
  backTo: string;
  linkCopied: boolean;
  canEdit: boolean;
  /** Optional PDF action placed directly in the hero when no discipline list follows. */
  heroAction?: ReactNode;
  onShare: () => void;
  onSaveCalendar: () => void;
  onLock: () => void;
}

/**
 * Top of the match page. Before a match, date and hall lead; during and after a
 * match, the court with all discipline flights and the score lead.
 */
export function MatchHero({
  view,
  summary,
  team,
  hall,
  disciplineViews,
  disciplineCount,
  activeCode,
  lastPoint,
  now,
  backTo,
  linkCopied,
  canEdit,
  heroAction,
  onShare,
  onSaveCalendar,
  onLock,
}: MatchHeroProps) {
  const { tie, state, score } = view;
  const isBefore = state === 'upcoming' || state === 'postponed' || state === 'begun';
  const isToday = daysUntil(tie.scheduledAt, now) === 0;
  const isCancelled = state === 'cancelled';

  const useMultiFlight =
    !isBefore &&
    !isCancelled &&
    !tie.tieWalkover &&
    !summary.usesHeadlineFallback &&
    hasFlights(disciplineViews);

  const markProps = { isOff: isCancelled, className: 'bw-end' };
  const ownMark = <TeamMark team={team} clubName={view.ownName} {...markProps} />;
  const opponentMark = <TeamMark clubName={view.opponentName} {...markProps} />;

  const teamStrength = (side: Side) => {
    if (!view.leader) return '';
    return view.leader === side ? 'is-winner' : 'is-loser';
  };

  const contextParts = [
    team ? glueNumber(team.division) : 'BLV-NRW',
    `${tie.matchday}. Spieltag`,
  ];

  const whenLead =
    state === 'begun'
      ? 'Hat begonnen, noch kein Stand'
      : state === 'postponed'
        ? 'Verlegt, bisher geplant für'
        : capitalize(until(tie.scheduledAt, now));

  const closenessText = describeVerdictNote(view, summary, disciplineViews, disciplineCount);

  return (
    <header>
      <div className="bw-match-bar">
        <Link to={backTo} className="bw-match-back">
          <Icon name="left" size={20} />
          <span>Spielplan</span>
        </Link>
        <div className="bw-match-bar-actions">
          <Button icon={linkCopied ? 'check' : 'share'} onClick={onShare}>
            {linkCopied ? 'Kopiert' : 'Teilen'}
          </Button>
          {canEdit && (
            <Button icon="captainOpen" onClick={onLock}>
              Sperren
            </Button>
          )}
        </div>
      </div>

      <p className="bw-match-context">
        {contextParts.join(', ')}
        {!isBefore && (
          <>
            {', '}
            <time dateTime={tie.scheduledAt}>
              {dayLong(tie.scheduledAt)}, {clock(tie.scheduledAt)}
            </time>
          </>
        )}
      </p>

      <div
        className={`bw-match-hero ${isBefore ? 'is-planned' : ''}`}
        data-state={state}
      >
        <div className="bw-match-stage">
          <div className="bw-court bw-court-hero">
            {useMultiFlight ? (
              <ResultCourt
                views={disciplineViews}
                drawKey={`match-${tie.id}`}
                active={activeCode}
              />
            ) : (
              <Flight
                flight={view.flight}
                size="hero"
                drawKey={`match-${tie.id}`}
                point={lastPoint}
              />
            )}
            {tie.isHome ? ownMark : opponentMark}
            {tie.isHome ? opponentMark : ownMark}
          </div>

          <h1 className="bw-match-teams">
            <span
              className={`bw-match-team is-home ${teamStrength('home')} ${nameClass(view.homeName)}`}
            >
              {view.homeName}
            </span>
            <span className="sr-only"> gegen </span>
            <span
              className={`bw-match-team is-guest ${teamStrength('guest')} ${nameClass(view.guestName)}`}
            >
              {view.guestName}
            </span>
          </h1>

          {!isBefore && (
            <div className="bw-match-score-wrap">
              {score ? (
                <Score home={score[0]} guest={score[1]} size="xl" />
              ) : state === 'open' || state === 'missing' ? (
                <span
                  className="bw-score bw-score-xl"
                  aria-label="Noch kein Ergebnis"
                >
                  <span>–</span>
                  <span className="bw-score-sign"> : </span>
                  <span>–</span>
                </span>
              ) : (
                <p className="bw-display bw-match-status-word">{view.word}</p>
              )}
            </div>
          )}
        </div>

        <div className="bw-match-info">
          {isBefore ? (
            <>
              <p className="bw-match-when-lead">{whenLead}</p>
              <p className="bw-display bw-match-date">
                <span>{isToday ? 'Heute' : dayShort(tie.scheduledAt)}</span>
                <span>{clock(tie.scheduledAt)}</span>
              </p>
              <div className="bw-match-place-block">
                <MatchVenue
                  hall={hall}
                  isPrimary
                  onSaveCalendar={onSaveCalendar}
                />
              </div>
            </>
          ) : (
            <div className="bw-match-verdict">
              {state === 'live' ? (
                <p className="bw-match-verdict-title">
                  <LiveTag /> {view.longWord}
                </p>
              ) : view.isPlayed ? (
                <p className="bw-match-verdict-title">{view.longWord}</p>
              ) : state === 'open' || state === 'missing' ? (
                <p className="bw-match-verdict-title">Offen</p>
              ) : null}

              {closenessText && (
                <p className="mt-1.5 text-ink-soft">{closenessText}</p>
              )}

              {hall && (
                <p className="bw-small mt-1">{hallName(hall)}</p>
              )}

              {(view.isPlayed || state === 'live') && !summary.usesHeadlineFallback && (
                <dl className="bw-match-totals">
                  <div>
                    <dt>Sätze</dt>
                    <dd>
                      <Score
                        home={summary.homeSets}
                        guest={summary.awaySets}
                        size="s"
                      />
                    </dd>
                  </div>
                  <div>
                    <dt>Bälle</dt>
                    <dd>
                      <Score
                        home={summary.homePoints}
                        guest={summary.awayPoints}
                        size="s"
                      />
                    </dd>
                  </div>
                  {summary.winner !== 'pending' && (
                    <div>
                      <dt>Punkte</dt>
                      <dd>
                        <Score
                          home={summary.leaguePoints.home}
                          guest={summary.leaguePoints.away}
                          size="s"
                        />
                      </dd>
                    </div>
                  )}
                </dl>
              )}

              {heroAction && (
                <div className="bw-match-hero-action">{heroAction}</div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

function capitalize(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}

function describeVerdictNote(
  view: MatchView,
  summary: TieSummary,
  disciplines: readonly DisciplineView[],
  total: number,
): string | null {
  const { tie, state } = view;
  if (state === 'cancelled') {
    return 'Diese Begegnung zählt nicht für die Tabelle.';
  }
  if (state === 'open' || state === 'missing') {
    return 'Sobald der Verband oder ein Kapitän das Ergebnis einträgt, steht es hier.';
  }
  if (state === 'live') {
    const running = disciplines.filter((d) => d.state === 'live').length;
    const parts = [
      `${summary.decidedDisciplines} von ${total} Spielen beendet`,
      running > 0 ? `${count(running, 'Spiel', 'Spiele')} auf dem Feld` : null,
    ].filter(Boolean);
    return `${parts.join(', ')}.`;
  }
  if (!view.isPlayed) return null;
  if (tie.tieWalkover) {
    const winnerName =
      tie.tieWalkover === 'home_walkover_win' ? view.homeName : view.guestName;
    return `Gesamtbegegnung kampflos für ${winnerName} gewertet.`;
  }
  if (summary.usesHeadlineFallback) {
    return summary.decidedDisciplines === 0
      ? 'Offizielles Endergebnis übernommen – Einzelergebnisse noch nicht eingetragen.'
      : 'Offizielles Endergebnis von turnier.de. Die Einzelergebnisse sind nicht vollständig oder ergeben eine andere Summe.';
  }
  const threeSetters = disciplines.filter(
    (d) => d.state === 'played' && d.sets.length === 3,
  ).length;
  const walkovers = disciplines.filter((d) => d.state === 'walkover').length;
  const retired = disciplines.filter((d) => d.state === 'retired').length;
  const notes = [
    threeSetters > 0
      ? `${count(threeSetters, 'Spiel ging', 'Spiele gingen')} in den dritten Satz`
      : null,
    walkovers > 0 ? `${walkovers} kampflos` : null,
    retired > 0 ? `${retired} nach Aufgabe` : null,
  ].filter(Boolean);
  if (notes.length > 0) return `${notes.join(', ')}.`;
  return summary.decidedDisciplines > 0 ? 'Alle Spiele in zwei Sätzen entschieden.' : null;
}
