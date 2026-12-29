import {
  canIncrementScore,
  getSetWinner,
  getWinnerFromSets,
} from '../../domain/scoring';
import type { SetScore } from '../../types/domain';

/**
 * Who made which point. The match itself stores only "14:11". For "take back
 * the last point", the landing-point course, and the service, the scorer
 * remembers the order of points on this phone while the tab is open.
 */
export type ScoreSide = 'home' | 'away';

/** One list per set, the oldest point first. */
export type PointLog = readonly (readonly ScoreSide[])[];

export interface RallyMemory {
  log: PointLog;
  /** The guest stands left, as the captain sees it from their side of the court. */
  isTurned: boolean;
}

export const NO_MEMORY: RallyMemory = { log: [[], [], []], isTurned: false };

const STORAGE_PREFIX = 'bvm_ballw_rally:';

export function readMemory(key: string): RallyMemory {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + key);
    const stored = raw ? (JSON.parse(raw) as RallyMemory) : null;
    if (!stored || !Array.isArray(stored.log) || stored.log.length !== 3) {
      return NO_MEMORY;
    }
    return stored;
  } catch {
    return NO_MEMORY;
  }
}

export function writeMemory(key: string, memory: RallyMemory): void {
  try {
    sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(memory));
  } catch {
    // Without storage the scorer forgets the order when the page reloads
  }
}

export function otherSide(side: ScoreSide): ScoreSide {
  return side === 'home' ? 'away' : 'home';
}

export function threeSets(sets: readonly SetScore[]): [SetScore, SetScore, SetScore] {
  const at = (index: number): SetScore => ({
    home: sets[index]?.home ?? 0,
    away: sets[index]?.away ?? 0,
  });
  return [at(0), at(1), at(2)];
}

export function isStarted(set: SetScore): boolean {
  return set.home > 0 || set.away > 0;
}

/** Lists that do not fit the score (typed result, other phone) are ignored. */
export function matchingLog(log: PointLog, sets: readonly SetScore[]): PointLog {
  return threeSets(sets).map((set, index) => {
    const points = log[index] ?? [];
    const home = points.filter((side) => side === 'home').length;
    return home === set.home && points.length - home === set.away ? points : [];
  });
}

export function withPoint(log: PointLog, setIndex: number, side: ScoreSide): PointLog {
  return log.map((points, index) => (index === setIndex ? [...points, side] : points));
}

/** Removes the latest point of one side from a set log. */
export function withoutPoint(log: PointLog, setIndex: number, side: ScoreSide): PointLog {
  return log.map((points, index) => {
    if (index !== setIndex) return points;
    const last = points.lastIndexOf(side);
    if (last === -1) return points;
    return points.filter((_, i) => i !== last);
  });
}

export interface LastPoint {
  setIndex: number;
  side: ScoreSide;
}

/**
 * Fallback last point from session log when no local undo snapshot exists.
 */
export function lastPoint(
  log: PointLog,
  sets: readonly SetScore[],
  setIndex: number,
): LastPoint | null {
  const all = threeSets(sets);
  let index = setIndex;
  while (index > 0 && !isStarted(all[index]!)) index -= 1;
  const side = log[index]?.at(-1);
  return side ? { setIndex: index, side } : null;
}

/** The side that scored the most recent streak, and how many points in a row. */
export function currentRun(
  points: readonly ScoreSide[],
): { side: ScoreSide; length: number } | null {
  const side = points.at(-1);
  if (!side) return null;
  let length = 0;
  while (points.at(-1 - length) === side) length += 1;
  return { side, length };
}

/** Whoever wins a rally serves next. Whoever wins a set opens the next one. */
export function serverOf(
  log: PointLog,
  sets: readonly SetScore[],
  setIndex: number,
): ScoreSide | null {
  const all = threeSets(sets);
  const set = all[setIndex]!;
  if (getSetWinner(set)) return null;
  if (isStarted(set)) return log[setIndex]?.at(-1) ?? null;
  return setIndex > 0 ? getSetWinner(all[setIndex - 1]!) : null;
}

/** Even points: serve from the right. Odd points: from the left. */
export function serviceCourt(points: number): string {
  return points % 2 === 0 ? 'rechts' : 'links';
}

/** Sides that win the set (or the match) with their next point. */
export function oneAway(
  sets: readonly SetScore[],
  setIndex: number,
): { side: ScoreSide; isMatch: boolean }[] {
  const all = threeSets(sets);
  const set = all[setIndex]!;
  return (['home', 'away'] as const)
    .filter((side) => canIncrementScore(set, side))
    .map((side) => {
      const next = { ...set, [side]: set[side] + 1 };
      const after = all.map((item, index) => (index === setIndex ? next : item));
      return {
        side,
        wins: getSetWinner(next) === side,
        isMatch: getWinnerFromSets(after.slice(0, setIndex + 1)) === side,
      };
    })
    .filter((item) => item.wins)
    .map(({ side, isMatch }) => ({ side, isMatch }));
}

export interface MomentCall {
  text: string;
  isUrgent: boolean;
  isChangeEnds: boolean;
}

/**
 * One short line that says what is special right now, like the voice of an
 * umpire. Explicitly tells the change of ends at 11 in set 3.
 */
export function describeMoment(
  sets: readonly SetScore[],
  setIndex: number,
  log: PointLog,
  nameOf: (side: ScoreSide) => string,
): MomentCall {
  const all = threeSets(sets);
  const set = all[setIndex]!;
  if (getSetWinner(set)) {
    return { text: '', isUrgent: false, isChangeEnds: false };
  }
  if (!all.some(isStarted)) {
    return {
      text: 'Tippe auf die Seite, die den Punkt macht.',
      isUrgent: false,
      isChangeEnds: false,
    };
  }

  const close = oneAway(sets, setIndex);
  if (close.length > 1) {
    return {
      text: 'Der nächste Punkt entscheidet.',
      isUrgent: true,
      isChangeEnds: false,
    };
  }
  if (close[0]) {
    return {
      text: `${close[0].isMatch ? 'Matchball' : 'Satzball'} ${nameOf(close[0].side)}`,
      isUrgent: true,
      isChangeEnds: false,
    };
  }
  if (set.home >= 20 && set.away >= 20) {
    return {
      text: 'Verlängerung: 2 Punkte Vorsprung nötig',
      isUrgent: true,
      isChangeEnds: false,
    };
  }

  const last = log[setIndex]?.at(-1);
  const leader: ScoreSide = set.home > set.away ? 'home' : 'away';
  const isInterval =
    set[leader] === 11 &&
    set[otherSide(leader)] < 11 &&
    (!last || last === leader);
  if (isInterval) {
    return setIndex === 2
      ? {
          text: 'Seitenwechsel bei 11, 1 Minute Pause',
          isUrgent: true,
          isChangeEnds: true,
        }
      : {
          text: 'Pause bei 11 Punkten (höchstens 1 Minute)',
          isUrgent: true,
          isChangeEnds: false,
        };
  }

  const run = currentRun(log[setIndex] ?? []);
  if (run && run.length >= 4) {
    return {
      text: `${run.length} Punkte in Folge für ${nameOf(run.side)}`,
      isUrgent: false,
      isChangeEnds: false,
    };
  }
  return { text: '', isUrgent: false, isChangeEnds: false };
}
