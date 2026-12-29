import { LiveTag, nameClass } from '../../design/MatchCard';
import type { Side } from '../../design/matchView';
import { Score } from '../../design/Score';
import type { DisciplineCode } from '../../types/domain';
import type { DisciplineView } from './disciplineView';
import { SetCourt } from './SetCourt';

interface DisciplineListProps {
  views: readonly DisciplineView[];
  isHomeBvm: boolean;
  homeTeamName: string;
  guestTeamName: string;
  drawPrefix: string;
  lastPoint?: { side: Side; count: number };
  editable: boolean;
  opponentSlotsFromGuest?: ReadonlySet<DisciplineCode>;
  onEdit?: (code: DisciplineCode) => void;
  onHighlight?: (code: DisciplineCode | null) => void;
}

/**
 * All 8 (Mini: 6) disciplines of a match. Every set is drawn as a flight over
 * one aligned net, with the exact set scores beside it and the winners bold.
 */
export function DisciplineList({
  views,
  isHomeBvm,
  homeTeamName,
  guestTeamName,
  drawPrefix,
  lastPoint,
  editable,
  opponentSlotsFromGuest,
  onEdit,
  onHighlight,
}: DisciplineListProps) {
  return (
    <div>
      <div className="bw-disc-cols" aria-hidden="true">
        <span className={`bw-disc-cols-home ${nameClass(homeTeamName)}`}>
          {homeTeamName}
        </span>
        <span className={`bw-disc-cols-guest ${nameClass(guestTeamName)}`}>
          {guestTeamName}
        </span>
        <span className="bw-disc-cols-sets">Sätze</span>
      </div>
      <ol className="bw-disc-list">
      {views.map((view) => {
        const { match, meta, state, winner, missing, sets, note } = view;
        const code = match.code;
        const isLive = state === 'live';
        const hasGuestHome = !isHomeBvm && Boolean(opponentSlotsFromGuest?.has(code));
        const hasGuestAway = isHomeBvm && Boolean(opponentSlotsFromGuest?.has(code));

        const hasAnyPlayers =
          view.homePlayers.length > 0 || view.guestPlayers.length > 0;

        const sideClass = (side: Side) => {
          if (state === 'none') return 'is-missing';
          if (missing === side && state === 'walkover') return 'is-missing';
          if (winner === side) return 'is-winner';
          if (winner !== null) return 'is-loser';
          if (!hasAnyPlayers) return 'is-missing';
          return 'is-open';
        };

        const renderPlayers = (side: Side) => {
          const players = side === 'home' ? view.homePlayers : view.guestPlayers;
          const isGuestEntered = side === 'home' ? hasGuestHome : hasGuestAway;
          if (players.length > 0) {
            return (
              <>
                {players.map((player, index) => (
                  <span key={`${player}-${index}`} className={nameClass(player)}>
                    {player}
                  </span>
                ))}
                {isGuestEntered && (
                  <span className="bw-disc-guest-tag">vom Gegner eingetragen</span>
                )}
              </>
            );
          }
          if (state === 'walkover') {
            if (missing === side) return <span>Nicht angetreten</span>;
            return <span>–</span>;
          }
          if (state === 'none') {
            return <span>Nicht angetreten</span>;
          }
          if (state === 'played' || state === 'retired') {
            return <span>–</span>;
          }
          if (!hasAnyPlayers) {
            return side === 'home' ? <span>Aufstellung offen</span> : null;
          }
          return <span>Offen</span>;
        };

        const stateLabel = stateWord(view);

        const body = (
          <div className="bw-disc-grid">
            <div className="bw-disc-top">
              <div className="bw-disc-head">
                <span className="bw-disc-code">{meta.shortLabel}</span>
                {match.court !== undefined && (
                  <span className="bw-disc-state">Feld {match.court}</span>
                )}
                {isLive && <LiveTag />}
                {!isLive && stateLabel && (
                  <span className="bw-disc-state">{stateLabel}</span>
                )}
              </div>

              <div className="bw-disc-sets">
                {sets.length > 0 ? (
                  sets.map((set, index) => (
                    <Score
                      key={index}
                      home={set.home}
                      guest={set.guest}
                      size="s"
                      className={set.isAwarded ? 'bw-disc-set-awarded' : undefined}
                    />
                  ))
                ) : state === 'walkover' && winner ? (
                  <>
                    <span className="bw-score bw-score-s bw-disc-set-awarded">
                      <span>{winner === 'home' ? 21 : 0}</span>
                      <span className="bw-score-sign">:</span>
                      <span>{winner === 'guest' ? 21 : 0}</span>
                    </span>
                    <span className="bw-score bw-score-s bw-disc-set-awarded">
                      <span>{winner === 'home' ? 21 : 0}</span>
                      <span className="bw-score-sign">:</span>
                      <span>{winner === 'guest' ? 21 : 0}</span>
                    </span>
                  </>
                ) : state === 'none' ? (
                  <span className="bw-score bw-score-s bw-disc-set-awarded">
                    <span>0</span>
                    <span className="bw-score-sign">:</span>
                    <span>0</span>
                  </span>
                ) : null}
                {editable && (
                  <span className="bw-disc-edit-tag" aria-hidden="true">
                    Zählen
                  </span>
                )}
              </div>
            </div>

            <div className={`bw-disc-side bw-disc-home ${sideClass('home')}`}>
              {renderPlayers('home')}
            </div>

            <div className="bw-disc-court">
              <SetCourt
                view={view}
                isHome={isHomeBvm}
                drawKey={`${drawPrefix}-${code}`}
                point={isLive ? lastPoint : undefined}
              />
            </div>

            <div className={`bw-disc-side bw-disc-guest ${sideClass('guest')}`}>
              {renderPlayers('guest')}
            </div>

            {note && <p className="bw-disc-note">{note}</p>}
          </div>
        );

        const canHighlight =
          view.flight.kind !== 'coming' && view.flight.kind !== 'none';

        return (
          <li
            key={code}
            className={`bw-disc-item ${isLive ? 'is-live' : ''}`}
            onMouseEnter={canHighlight ? () => onHighlight?.(code) : undefined}
            onMouseLeave={canHighlight ? () => onHighlight?.(null) : undefined}
          >
            {editable && onEdit ? (
              <button
                type="button"
                className="bw-disc-btn"
                aria-label={`${view.sentence} Zum Zählen öffnen`}
                onFocus={canHighlight ? () => onHighlight?.(code) : undefined}
                onBlur={canHighlight ? () => onHighlight?.(null) : undefined}
                onClick={() => onEdit(code)}
              >
                {body}
              </button>
            ) : (
              <div>
                <span className="sr-only">{view.sentence}</span>
                <div aria-hidden="true">{body}</div>
              </div>
            )}
          </li>
        );
      })}
      </ol>
    </div>
  );
}

function stateWord(view: DisciplineView): string | null {
  switch (view.state) {
    case 'walkover':
      return 'Kampflos';
    case 'retired':
      return view.missing === 'home'
        ? 'Aufgabe Heim'
        : view.missing === 'guest'
          ? 'Aufgabe Gast'
          : 'Aufgabe';
    case 'none':
      return 'Nicht gespielt';
    case 'coming':
      return view.homePlayers.length + view.guestPlayers.length > 0
        ? 'Offen'
        : 'Noch offen';
    case 'undecided':
      return 'Offen';
    default:
      return null;
  }
}
