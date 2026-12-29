import { describe, expect, it } from 'vitest';
import { describeTie, isRunning } from '../design/matchView';
import { DISCIPLINE_ORDER, type DisciplineMatch, type Tie } from '../types/domain';

/** 23 January 2027, 18:00 in Germany */
const START = '2027-01-23T17:00:00.000Z';
const at = (iso: string) => new Date(iso).getTime();
const game = (code: DisciplineMatch['code'], isWon: boolean): DisciplineMatch => ({
  code,
  homePlayers: [],
  awayPlayers: [],
  sets: isWon ? [{ home: 21, away: 12 }, { home: 21, away: 14 }] : [],
  outcome: isWon ? 'completed' : 'pending',
});
const tieWith = (won: number, status: Tie['status'] = 'scheduled'): Tie => ({
  id: 't1',
  season: '2026-27',
  teamId: 'bvm-7',
  category: 'senioren',
  matchday: 9,
  isHome: true,
  homeTeamName: '1. BV Mülheim 7',
  awayTeamName: 'Muster 2',
  opponentName: 'Muster 2',
  scheduledAt: START,
  venueId: 'v1',
  status,
  disciplines: DISCIPLINE_ORDER.map((code, index) => game(code, index < won)),
  revision: 1,
  updatedAt: START,
});

describe('A match with results, but without the button "Live"', () => {
  it('runs on the day of the match as soon as one game has a result', () => {
    const now = at('2027-01-23T17:40:00.000Z');
    expect(isRunning(tieWith(1), now)).toBe(true);
    expect(describeTie(tieWith(1), undefined, now)).toMatchObject({ state: 'live', score: [1, 0] });
    expect(describeTie(tieWith(0), undefined, now)).toMatchObject({ state: 'begun', score: null });
  });

  it('does not run on another day', () => {
    const before = at('2027-01-20T12:00:00.000Z');
    expect(describeTie(tieWith(1), undefined, before).state).toBe('upcoming');
    const later = at('2027-01-24T12:00:00.000Z');
    expect(describeTie(tieWith(3), undefined, later)).toMatchObject({ state: 'open', score: [3, 0] });
  });

  it('is over when all games have a result', () => {
    const now = at('2027-01-23T19:30:00.000Z');
    expect(describeTie(tieWith(8), undefined, now)).toMatchObject({ state: 'win', score: [8, 0] });
    expect(isRunning(tieWith(8), now)).toBe(false);
  });
});
