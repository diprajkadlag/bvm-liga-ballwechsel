import { summarizeTie } from '../domain/aggregation';
import { evaluateDiscipline } from '../domain/scoring';
import { isAwaitingResult } from '../domain/tieStatus';
import { getBerlinDateKey } from '../domain/timezone';
import {
  getDisciplineOrderForTie,
  type DisciplineMatch,
  type Team,
  type Tie,
  type Venue,
} from '../types/domain';
import { landingDepth } from './flightPath';
import { clock, dayLong, glueNumber } from './format';

/**
 * Turns the data of a match into what a person sees: one state, one word and
 * one flight. Every match part of the design reads this view and nothing else,
 * so a state looks the same on every page.
 */

export type Side = 'home' | 'guest';

/** Who the flight belongs to. BVM is crimson, the opponent is steel blue. */
export type Tone = 'bvm' | 'opponent' | 'neutral';

export type FlightSpec =
  /** Played: the shuttle lies in the court of the loser. */
  | { kind: 'landed'; from: Side; depth: number; tone: Tone }
  /** Played, nobody won: the shuttle hangs on the net cord. */
  | { kind: 'cord' }
  /** Running: the shuttle is in the air. `known` = there is a score. */
  | { kind: 'air'; from: Side; depth: number; tone: Tone; known: boolean }
  /** Won without a match: only a landing mark, no flight. */
  | { kind: 'walkover'; from: Side; depth: number; tone: Tone }
  /** Still to come: start point and thin dotted line. */
  | { kind: 'coming' }
  /** Over, but the result is not known: the line gets lost behind the net. */
  | { kind: 'lost' }
  /** Cancelled: no net, no flight. */
  | { kind: 'none' };

export type MatchState =
  | 'live'
  | 'begun'
  | 'upcoming'
  | 'postponed'
  | 'open'
  | 'missing'
  | 'cancelled'
  | 'win'
  | 'draw'
  | 'loss';

export interface MatchView {
  tie: Tie;
  state: MatchState;
  /** There is a final result. */
  isPlayed: boolean;
  /** Home first. Null when there is no score to show. */
  score: readonly [number, number] | null;
  /** The side with more matches so far. */
  leader: Side | null;
  homeName: string;
  guestName: string;
  /** "BVM 7" */
  ownName: string;
  opponentName: string;
  flight: FlightSpec;
  /** One or two words for the state: "Sieg", "Live", "Ergebnis offen". */
  word: string;
  /** The same with the size of the win: "Klarer Sieg", "Knappe Niederlage". */
  longWord: string;
  /** Extra fact, for example "Kampflos" or an official note. */
  note: string | null;
  /** Everything in one sentence, for screen readers. */
  sentence: string;
}

type Size = 'close' | 'fair' | 'clear' | 'total';

function sizeOf(margin: number, total: number): Size {
  const share = total > 0 ? margin / total : 0;
  if (share >= 1) return 'total';
  if (share > 0.6) return 'clear';
  return share > 0.34 ? 'fair' : 'close';
}

const WIN_WORDS: Record<Size, string> = {
  close: 'Knapper Sieg',
  fair: 'Deutlicher Sieg',
  clear: 'Klarer Sieg',
  total: 'Sieg zu null',
};
const LOSS_WORDS: Record<Size, string> = {
  close: 'Knappe Niederlage',
  fair: 'Deutliche Niederlage',
  clear: 'Klare Niederlage',
  total: 'Niederlage zu null',
};

export function ownTeamName(tie: Tie, team: Team | undefined): string {
  if (team) return team.shortName;
  return (tie.isHome ? tie.homeTeamName : tie.awayTeamName).replace(/^1\.\s*/, '');
}

/**
 * The captain starts a match with the button "Live". On the day of the match it
 * also runs as soon as one game has a result: the button is easy to forget.
 */
export function isRunning(tie: Tie, nowMs: number = Date.now()): boolean {
  if (tie.status !== 'scheduled') return tie.status === 'live';
  const { winner, decidedDisciplines } = summarizeTie(tie);
  return (
    winner === 'pending' &&
    decidedDisciplines > 0 &&
    !isAwaitingResult(tie, nowMs) &&
    getBerlinDateKey(tie.scheduledAt) <= getBerlinDateKey(new Date(nowMs))
  );
}

export function describeTie(
  tie: Tie,
  team: Team | undefined,
  nowMs: number = Date.now(),
): MatchView {
  const summary = summarizeTie(tie);
  const own = glueNumber(ownTeamName(tie, team));
  const opponent = glueNumber(tie.opponentName);
  const { homeMatches, awayMatches } = summary;
  const margin = Math.abs(homeMatches - awayMatches);
  const total = homeMatches + awayMatches;
  const leader: Side | null =
    homeMatches > awayMatches ? 'home' : awayMatches > homeMatches ? 'guest' : null;
  const tone: Tone =
    leader === null ? 'neutral' : (leader === 'home') === tie.isHome ? 'bvm' : 'opponent';
  const depth = landingDepth(margin, total);

  const base = {
    tie,
    leader,
    homeName: tie.isHome ? own : opponent,
    guestName: tie.isHome ? opponent : own,
    ownName: own,
    opponentName: opponent,
    note: null as string | null,
  };
  const meeting = `${own} ${tie.isHome ? 'gegen' : 'bei'} ${opponent}`;
  const day = `${dayLong(tie.scheduledAt)}, ${clock(tie.scheduledAt)}`;

  if (tie.status === 'cancelled') {
    return {
      ...base,
      state: 'cancelled',
      isPlayed: false,
      score: null,
      leader: null,
      flight: { kind: 'none' },
      word: 'Abgesagt',
      longWord: 'Abgesagt',
      sentence: `${meeting}, abgesagt, war geplant für ${day}`,
    };
  }

  if (summary.bvmOutcome !== 'pending') {
    const isWalkover = Boolean(tie.tieWalkover);
    const size = sizeOf(margin, total);
    const word =
      summary.bvmOutcome === 'win'
        ? 'Sieg'
        : summary.bvmOutcome === 'loss'
          ? 'Niederlage'
          : 'Unentschieden';
    const longWord = isWalkover
      ? summary.bvmOutcome === 'win'
        ? 'Kampflos gewonnen'
        : 'Kampflos verloren'
      : summary.bvmOutcome === 'win'
        ? WIN_WORDS[size]
        : summary.bvmOutcome === 'loss'
          ? LOSS_WORDS[size]
          : 'Unentschieden';
    const flight: FlightSpec =
      leader === null
        ? { kind: 'cord' }
        : { kind: isWalkover ? 'walkover' : 'landed', from: leader, depth, tone };
    return {
      ...base,
      state: summary.bvmOutcome,
      isPlayed: true,
      score: [homeMatches, awayMatches],
      flight,
      word: isWalkover ? 'Kampflos' : word,
      longWord,
      note: summary.usesHeadlineFallback ? 'Nur das Endergebnis ist bekannt.' : null,
      sentence: `${meeting}, ${homeMatches} zu ${awayMatches}, ${longWord}, ${day}`,
    };
  }

  const hasScore = summary.decidedDisciplines > 0 || tie.status === 'live';
  if (isRunning(tie, nowMs)) {
    return {
      ...base,
      state: 'live',
      isPlayed: false,
      score: [homeMatches, awayMatches],
      flight: {
        kind: 'air',
        from: leader ?? 'home',
        depth: leader ? depth : 0.3,
        tone,
        known: true,
      },
      word: 'Live',
      longWord:
        tone === 'bvm'
          ? `${own} führt`
          : tone === 'opponent'
            ? `${opponent} führt`
            : 'Gleichstand',
      sentence: `${meeting}, live, Zwischenstand ${homeMatches} zu ${awayMatches}`,
    };
  }

  if (tie.status === 'completed') {
    return {
      ...base,
      state: 'missing',
      isPlayed: false,
      score: null,
      flight: { kind: 'lost' },
      word: 'Offen',
      longWord: 'Ergebnis offen',
      sentence: `${meeting}, beendet, das Ergebnis ist offen, ${day}`,
    };
  }

  if (tie.status === 'postponed') {
    return {
      ...base,
      state: 'postponed',
      isPlayed: false,
      score: null,
      flight: { kind: 'coming' },
      word: 'Verlegt',
      longWord: 'Verlegt',
      sentence: `${meeting}, verlegt, bisher geplant für ${day}`,
    };
  }

  if (isAwaitingResult(tie, nowMs)) {
    return {
      ...base,
      state: 'open',
      isPlayed: false,
      score: hasScore ? [homeMatches, awayMatches] : null,
      flight: { kind: 'lost' },
      word: 'Offen',
      longWord: 'Ergebnis offen',
      sentence: `${meeting}, gespielt, das Ergebnis ist noch offen, ${day}`,
    };
  }

  if (new Date(tie.scheduledAt).getTime() <= nowMs) {
    return {
      ...base,
      state: 'begun',
      isPlayed: false,
      score: hasScore ? [homeMatches, awayMatches] : null,
      flight: { kind: 'air', from: 'home', depth: 0.3, tone: 'neutral', known: false },
      word: 'Hat begonnen',
      longWord: 'Hat begonnen, noch kein Stand',
      sentence: `${meeting}, hat um ${clock(tie.scheduledAt)} begonnen, noch kein Stand`,
    };
  }

  return {
    ...base,
    state: 'upcoming',
    isPlayed: false,
    score: null,
    flight: { kind: 'coming' },
    word: 'Kommt noch',
    longWord: 'Kommt noch',
    sentence: `${meeting}, am ${day}`,
  };
}

/** The flight of one discipline (1. HD, DD, ...). Clear in points means deep. */
export function describeDiscipline(match: DisciplineMatch, isHome: boolean): FlightSpec {
  const result = evaluateDiscipline(match);
  const [homeSets, guestSets] = result.setsWon;
  const [homePoints, guestPoints] = result.points;
  const winner: Side | null =
    result.winner === 'home' ? 'home' : result.winner === 'away' ? 'guest' : null;

  if (match.outcome === 'home_walkover_win' || match.outcome === 'away_walkover_win') {
    const from: Side = match.outcome === 'home_walkover_win' ? 'home' : 'guest';
    return {
      kind: 'walkover',
      from,
      depth: 0.96,
      tone: (from === 'home') === isHome ? 'bvm' : 'opponent',
    };
  }

  const from: Side | null =
    winner ??
    (homeSets !== guestSets
      ? homeSets > guestSets
        ? 'home'
        : 'guest'
      : homePoints !== guestPoints
        ? homePoints > guestPoints
          ? 'home'
          : 'guest'
        : null);
  const share =
    homePoints + guestPoints > 0
      ? Math.abs(homePoints - guestPoints) / (homePoints + guestPoints)
      : 0;
  // Three sets are always close. Two sets are deeper, the more points lie between.
  const isCloseMatch = Math.min(homeSets, guestSets) > 0;
  const depth = isCloseMatch
    ? 0.15 + Math.min(0.17, share)
    : Math.min(0.96, 0.4 + share * 1.25);
  const tone: Tone =
    from === null ? 'neutral' : (from === 'home') === isHome ? 'bvm' : 'opponent';

  if (result.isDecided && winner) return { kind: 'landed', from: winner, depth, tone };
  if (result.isLive) return { kind: 'air', from: from ?? 'home', depth, tone, known: true };
  if (match.outcome === 'double_walkover') return { kind: 'none' };
  return { kind: 'coming' };
}

export interface LiveCourt {
  match: DisciplineMatch;
  sets: DisciplineMatch['sets'];
}

/** The disciplines that are on a court right now. */
export function liveDisciplines(tie: Tie): LiveCourt[] {
  return getDisciplineOrderForTie(tie)
    .map((code) => tie.disciplines.find((d) => d.code === code))
    .filter((d): d is DisciplineMatch => d !== undefined && d.outcome === 'live')
    .map((match) => ({ match, sets: match.sets }));
}

/** The hall of a match: a special hall of this match, or the planned one. */
export function venueOf(tie: Tie, venuesById: Map<string, Venue>): Venue | undefined {
  return tie.venueOverride ?? venuesById.get(tie.venueId);
}
