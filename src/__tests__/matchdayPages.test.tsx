import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import type { Team, Tie } from '../types/domain';
import {
  disciplinesWith,
  makeTeam,
  makeTie,
  sets,
  stubLeagueFetch,
} from './helpers/leagueFixtures';

const TEAM_6 = makeTeam({
  id: 'bvm-6',
  number: 6,
  name: '1. BV Mülheim 6',
  shortName: 'BVM 6',
});
const WON = disciplinesWith({
  '1HD': { sets: sets('21:15', '21:18'), outcome: 'completed' },
});

function openPage(
  hash: string,
  now: string,
  ties: Tie[],
  teams: Team[] = [makeTeam()],
) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  stubLeagueFetch({ ties, teams });
  window.location.hash = hash;
  return render(<App />);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

describe('Live page on a matchday (Saturday, 16 January 2027)', () => {
  const finished = makeTie({
    id: 'finished',
    status: 'completed',
    disciplines: WON,
  });

  it('shows the results in the evening and does not say "spielfrei"', async () => {
    openPage(
      '#/live',
      '2027-01-16T22:00:00+01:00',
      [
        finished,
        makeTie({
          id: 'finished-6',
          teamId: 'bvm-6',
          homeTeamName: '1. BV Mülheim 6',
          status: 'completed',
          disciplines: WON,
        }),
        makeTie({ id: 'later', scheduledAt: '2027-01-23T17:00:00+01:00' }),
      ],
      [TEAM_6, makeTeam()],
    );
    expect(
      await screen.findByRole('heading', { name: 'Ergebnisse von heute' }),
    ).toBeInTheDocument();
    expect(screen.getByText('2 Begegnungen beendet')).toBeInTheDocument();
    expect(screen.getAllByText(/^Sieg,/)).toHaveLength(2);
    expect(screen.queryByText('Heute kein Spiel')).not.toBeInTheDocument();
  });

  it('counts running and finished matches', async () => {
    openPage(
      '#/live',
      '2027-01-16T19:30:00+01:00',
      [
        finished,
        makeTie({
          id: 'live-6',
          teamId: 'bvm-6',
          homeTeamName: '1. BV Mülheim 6',
          status: 'live',
        }),
      ],
      [TEAM_6, makeTeam()],
    );
    expect(
      await screen.findByRole('heading', { name: 'Live-Spieltag' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('1 aktive Begegnung heute · 1 beendet'),
    ).toBeInTheDocument();
  });

  it('still shows a match that is running after midnight', async () => {
    openPage('#/live', '2027-01-17T00:20:00+01:00', [
      makeTie({ status: 'live', scheduledAt: '2027-01-16T20:30:00+01:00' }),
    ]);
    expect(
      await screen.findByRole('heading', { name: 'Live-Spieltag' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Heute kein Spiel')).not.toBeInTheDocument();
  });

  it('says "kein Spiel" when the only match of the day is cancelled', async () => {
    openPage('#/live', '2027-01-16T12:00:00+01:00', [
      makeTie({ id: 'cancelled', status: 'cancelled' }),
      makeTie({
        id: 'next',
        awayTeamName: 'VfB GW Mülheim 5',
        opponentName: 'VfB GW Mülheim 5',
        scheduledAt: '2027-01-23T17:00:00+01:00',
      }),
    ]);
    expect(await screen.findByText('Heute kein Spiel')).toBeInTheDocument();
    expect(screen.getByText('VfB GW Mülheim 5')).toBeInTheDocument();
  });
});

describe('Next match of a team', () => {
  const ties = [
    makeTie({ id: 'today', status: 'live' }),
    makeTie({
      id: 'later',
      opponentName: 'VfB GW Mülheim 5',
      scheduledAt: '2027-01-23T17:00:00+01:00',
    }),
  ];

  async function openTeam() {
    fireEvent.click(await screen.findByRole('button', { name: /BVM 7/ }));
    return screen
      .getAllByRole('link', { name: /Zum Spiel/ })[0]!
      .closest<HTMLElement>('article, section')!;
  }

  it('is not in the list of teams, only in the opened team', async () => {
    openPage('#/teams', '2027-01-16T20:30:00+01:00', ties);
    const row = await screen.findByRole('button', { name: /BVM 7/ });
    expect(row).not.toHaveTextContent(/Osterfeld|Heim|Auswärts|\d{2}:\d{2}/);
    expect(row).not.toHaveAccessibleName(/Osterfeld/);
    expect(await openTeam()).toHaveTextContent('Tbd. Osterfeld 2');
  });

  it('stays the running match, also hours after its start', async () => {
    openPage('#/teams', '2027-01-16T20:30:00+01:00', ties);
    expect(await openTeam()).toHaveTextContent('Tbd. Osterfeld 2');
  });

  it('is the following one as soon as the match has ended', async () => {
    openPage('#/teams', '2027-01-16T20:30:00+01:00', [
      { ...ties[0]!, status: 'completed', disciplines: WON },
      ties[1]!,
    ]);
    expect(await openTeam()).toHaveTextContent('VfB GW Mülheim 5');
  });
});

describe('Label of a match without a result', () => {
  async function stateOfTheCard(view: string, now: string) {
    const { unmount } = openPage(`#/spielplan?view=${view}`, now, [makeTie()]);
    const [opponent] = await screen.findAllByText('Tbd. Osterfeld 2');
    const card = opponent!.closest<HTMLElement>('[data-state]')!;
    const result = {
      state: card.dataset.state,
      hasOffen: within(card).queryByText(/Offen/) !== null,
      hasDashes: within(card).queryByLabelText('Noch kein Ergebnis') !== null,
      hasTime: within(card).queryAllByText(/17\s*Uhr/).length > 0,
    };
    unmount();
    return result;
  }

  it.each(['karten', 'liste', 'wochenende'])(
    'is upcoming before the match and "Offen" on the next day (%s)',
    async (view) => {
      expect(await stateOfTheCard(view, '2027-01-16T10:00:00+01:00')).toEqual({
        state: 'upcoming',
        hasOffen: false,
        hasDashes: false,
        hasTime: true,
      });
      expect(
        await stateOfTheCard(view, '2027-01-17T10:00:00+01:00'),
      ).toMatchObject({
        state: 'open',
        hasOffen: true,
        hasDashes: true,
      });
    },
  );
});
