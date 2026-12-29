import { formatPlayerPair } from '../../domain/privacy';
import type { DisciplineCode, PlayerNameMode } from '../../types/domain';
import type { DisciplineView } from './disciplineView';

interface RunningCourtsProps {
  views: readonly DisciplineView[];
  nameMode: PlayerNameMode;
  onEdit?: (code: DisciplineCode) => void;
}

/**
 * Disciplines that are on a court right now, styled like the hall scoreboard
 * on the Live page. Captains tap a court to score it directly.
 */
export function RunningCourts({ views, nameMode, onEdit }: RunningCourtsProps) {
  if (views.length === 0) return null;
  return (
    <ul className="bw-courts">
      {views.map((view) => {
        const { match, meta } = view;
        const home = formatPlayerPair(match.homePlayers, nameMode);
        const guest = formatPlayerPair(match.awayPlayers, nameMode);
        const current = match.sets[match.sets.length - 1];
        const spoken = match.sets.map((set) => `${set.home} zu ${set.away}`).join(', ');
        const inner = (
          <>
            <span className="sr-only">
              {meta.fullLabel}
              {match.court ? ` auf Feld ${match.court}` : ''}: {home} gegen {guest}
              {spoken ? `, Sätze ${spoken}` : ''}
              {onEdit ? ', zum Zählen öffnen' : ''}
            </span>
            <span className="bw-courtline-head" aria-hidden="true">
              <b>{meta.shortLabel}</b>
              {match.court ? <span>Feld {match.court}</span> : null}
            </span>
            <span className="bw-courtline-names" aria-hidden="true">
              <span className={current && current.home > current.away ? 'font-semibold' : ''}>
                {home}
              </span>
              <span className={current && current.away > current.home ? 'font-semibold' : ''}>
                {guest}
              </span>
            </span>
            <span className="bw-courtline-sets" aria-hidden="true">
              {match.sets.map((set, index) => (
                <span key={index} className={set === current ? 'is-now' : undefined}>
                  <span className={set.home > set.away ? 'is-more' : ''}>{set.home}</span>
                  <span className={set.away > set.home ? 'is-more' : ''}>{set.away}</span>
                </span>
              ))}
            </span>
          </>
        );

        return (
          <li key={match.code}>
            {onEdit ? (
              <button
                type="button"
                className="bw-courtline bw-courtline-btn"
                onClick={() => onEdit(match.code)}
              >
                {inner}
              </button>
            ) : (
              <div className="bw-courtline">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
