import { describeDiscipline, type FlightSpec, type Side } from '../../design/matchView';
import { formatPlayerName } from '../../domain/privacy';
import { evaluateDiscipline, getSetWinner } from '../../domain/scoring';
import {
  DISCIPLINE_META,
  type DisciplineMeta,
  type DisciplineMatch,
  type PlayerNameMode,
} from '../../types/domain';

/**
 * Turns one discipline into what a person sees. List, drawing and screen
 * reader read this view and nothing else, so they always say the same.
 */

export type DisciplineState =
  /** Nobody is on the court yet. */
  | 'coming'
  | 'live'
  | 'played'
  /** One side stopped during the match. */
  | 'retired'
  /** One side did not come. */
  | 'walkover'
  /** Both sides did not come. */
  | 'none'
  /** There are points, but no winner and nobody plays. */
  | 'undecided';

export interface SetView {
  home: number;
  guest: number;
  /** Who won this set, or who leads while it runs. */
  side: Side | null;
  isRunning: boolean;
  /** The points were given, nobody played them. */
  isAwarded: boolean;
}

export interface DisciplineView {
  match: DisciplineMatch;
  meta: DisciplineMeta;
  state: DisciplineState;
  winner: Side | null;
  /** The side that stopped or did not come. */
  missing: Side | null;
  homePlayers: string[];
  guestPlayers: string[];
  sets: SetView[];
  /** The whole discipline as one flight, for the court with all disciplines. */
  flight: FlightSpec;
  /** A remark that the page does not already say with its own words. */
  note: string | null;
  /** Everything in one sentence, for screen readers. */
  sentence: string;
}

/** The import from turnier.de writes these remarks. The page has own words for them. */
const KNOWN_NOTES = new Set([
  'Kampflos (Gast nicht angetreten)',
  'Kampflos (Heim nicht angetreten)',
  'Aufgabe durch Gast',
  'Aufgabe durch Heim',
  'Nicht ausgetragen',
]);

function sideOf(winner: 'home' | 'away' | null): Side | null {
  return winner === 'away' ? 'guest' : winner;
}

function other(side: Side): Side {
  return side === 'home' ? 'guest' : 'home';
}

function leaderOf(home: number, guest: number): Side | null {
  return home > guest ? 'home' : guest > home ? 'guest' : null;
}

export function describeSets(
  match: DisciplineMatch,
  isHome: boolean,
  nameMode: PlayerNameMode,
): DisciplineView {
  const meta = DISCIPLINE_META[match.code];
  const result = evaluateDiscipline(match);
  const winner = sideOf(result.winner);
  const names = (players: string[]) =>
    players.filter((name) => name.trim()).map((name) => formatPlayerName(name, nameMode));

  const state: DisciplineState =
    match.outcome === 'double_walkover'
      ? 'none'
      : match.outcome === 'home_walkover_win' || match.outcome === 'away_walkover_win'
        ? 'walkover'
        : match.outcome === 'home_retired' || match.outcome === 'away_retired'
          ? 'retired'
          : result.isDecided
            ? 'played'
            : result.isLive
              ? 'live'
              : match.sets.length > 0
                ? 'undecided'
                : 'coming';

  const hasSets = state === 'played' || state === 'live' || state === 'retired' || state === 'undecided';
  const sets: SetView[] = hasSets
    ? match.sets.slice(0, 3).map((set, index) => {
        const isOver = getSetWinner(set) !== null;
        return {
          home: set.home,
          guest: set.away,
          side: leaderOf(set.home, set.away),
          isRunning: state === 'live' && !isOver && index === match.sets.length - 1,
          isAwarded:
            state === 'retired' && isOver && (result.officialSets[index]?.credited ?? false),
        };
      })
    : [];

  const missing =
    winner && (state === 'walkover' || state === 'retired') ? other(winner) : null;
  const note = match.note?.trim();
  const view = {
    match,
    meta,
    state,
    winner,
    missing,
    homePlayers: names(match.homePlayers),
    guestPlayers: names(match.awayPlayers),
    sets,
    flight: describeDiscipline(match, isHome),
    note: note && !KNOWN_NOTES.has(note) ? note : null,
  };
  return { ...view, sentence: sentenceOf(view) };
}

function sentenceOf(view: Omit<DisciplineView, 'sentence'>): string {
  const { match, meta, state, winner, sets } = view;
  const group = (side: Side) => {
    const players = side === 'home' ? view.homePlayers : view.guestPlayers;
    return players.length > 0 ? players.join(' und ') : side === 'home' ? 'Heim' : 'Gast';
  };
  const verb = (side: Side, one: string, many: string) =>
    (side === 'home' ? view.homePlayers : view.guestPlayers).length > 1 ? many : one;
  // The points of the winner come first, as a person says it
  const points = (first: Side) =>
    sets
      .map((set) =>
        first === 'home' ? `${set.home} zu ${set.guest}` : `${set.guest} zu ${set.home}`,
      )
      .join(', ');
  const start = `${meta.fullLabel}: `;

  if (state === 'none') return `${start}nicht gespielt, beide Seiten sind nicht angetreten.`;
  if (state === 'coming') {
    return view.homePlayers.length + view.guestPlayers.length > 0
      ? `${start}${group('home')} gegen ${group('guest')}, noch nicht gespielt.`
      : `${start}Aufstellung noch offen.`;
  }
  if (winner) {
    const loser = other(winner);
    if (state === 'walkover') {
      return `${start}${group(winner)} ${verb(winner, 'gewinnt', 'gewinnen')} kampflos, die andere Seite ist nicht angetreten.`;
    }
    const end =
      state === 'retired'
        ? ` ${group(loser)} ${verb(loser, 'hat', 'haben')} aufgegeben.`
        : '';
    return `${start}${group(winner)} ${verb(winner, 'gewinnt', 'gewinnen')} gegen ${group(loser)}${sets.length > 0 ? `, ${points(winner)}` : ''}.${end}`;
  }
  const where = match.court ? ` auf Feld ${match.court}` : '';
  return `${start}${state === 'live' ? `läuft${where}, ` : ''}${group('home')} gegen ${group('guest')}${sets.length > 0 ? `, ${points('home')}` : ''}.`;
}
