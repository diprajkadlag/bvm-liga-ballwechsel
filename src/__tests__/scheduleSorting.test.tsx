import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { sortScheduleTies } from '../domain/scheduleSort';
import type { Tie } from '../types/domain';
import { DEMO_CLUB_CONFIG } from './helpers/leagueFixtures';

const mockConfig = {
  clubName: '1. BV Mülheim',
  clubFullName: '1. Badminton-Verein Mülheim an der Ruhr e. V.',
  season: '2026/27',
  enableYouthCategory: false,
  privacy: { playerNameMode: 'full' },
  pinAuth: DEMO_CLUB_CONFIG.pinAuth,
};

const mockVenues = [
  {
    id: 'westenergie',
    name: 'Westenergie Sporthalle',
    street: 'An den Sportstätten 6',
    postalCode: '45468',
    city: 'Mülheim an der Ruhr',
  },
];

const mockTeams = [
  {
    id: 'bvm-1',
    number: 1,
    name: '1. BV Mülheim 1',
    shortName: 'BVM 1',
    category: 'senioren',
    season: '2026/27',
    division: '1. Bundesliga',
    scoringFormat: 'nrw-8-21',
    defaultVenueId: 'westenergie',
    roster: [],
  },
  {
    id: 'bvm-7',
    number: 7,
    name: '1. BV Mülheim 7',
    shortName: 'BVM 7',
    category: 'senioren',
    season: '2026/27',
    division: 'Kreisliga Nord 1',
    scoringFormat: 'nrw-8-21',
    defaultVenueId: 'westenergie',
    roster: [],
  },
];

const mockTies: Tie[] = [
  {
    id: 'tie-bvm7-sep',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 1,
    scheduledAt: '2026-09-12T18:00:00+02:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'Opponent September',
    opponentName: 'Opponent September',
    venueId: 'westenergie',
    status: 'completed',
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: '2026-09-12T21:00:00+02:00',
  },
  {
    id: 'tie-bvm7-nov',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 5,
    scheduledAt: '2026-11-14T18:00:00+01:00',
    isHome: false,
    homeTeamName: 'Opponent November',
    awayTeamName: '1. BV Mülheim 7',
    opponentName: 'Opponent November',
    venueId: 'westenergie',
    status: 'completed',
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: '2026-11-14T21:00:00+01:00',
  },
  {
    id: 'tie-bvm7-dec',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 7,
    scheduledAt: '2026-12-19T18:00:00+01:00',
    isHome: false,
    homeTeamName: 'Opponent December',
    awayTeamName: '1. BV Mülheim 7',
    opponentName: 'Opponent December',
    venueId: 'westenergie',
    status: 'completed',
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: '2026-12-19T21:00:00+01:00',
  },
  {
    id: 'tie-bvm1-dec',
    season: '2026/27',
    teamId: 'bvm-1',
    category: 'senioren',
    matchday: 7,
    scheduledAt: '2026-12-19T18:00:00+01:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 1',
    awayTeamName: 'Opponent SameTime BVM1',
    opponentName: 'Opponent SameTime BVM1',
    venueId: 'westenergie',
    status: 'completed',
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: '2026-12-19T21:00:00+01:00',
  },
  {
    id: 'tie-bvm7-jan',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 8,
    scheduledAt: '2027-01-16T18:00:00+01:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'Opponent January',
    opponentName: 'Opponent January',
    venueId: 'westenergie',
    status: 'scheduled',
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: '2026-12-19T21:00:00+01:00',
  },
  {
    id: 'tie-bvm7-feb',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 10,
    scheduledAt: '2027-02-13T18:00:00+01:00',
    isHome: false,
    homeTeamName: 'Opponent February',
    awayTeamName: '1. BV Mülheim 7',
    opponentName: 'Opponent February',
    venueId: 'westenergie',
    status: 'scheduled',
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: '2026-12-19T21:00:00+01:00',
  },
  {
    id: 'tie-bvm1-mar',
    season: '2026/27',
    teamId: 'bvm-1',
    category: 'senioren',
    matchday: 12,
    scheduledAt: '2027-03-14T11:00:00+01:00',
    isHome: false,
    homeTeamName: 'Opponent March',
    awayTeamName: '1. BV Mülheim 1',
    opponentName: 'Opponent March',
    venueId: 'westenergie',
    status: 'scheduled',
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: '2026-12-19T21:00:00+01:00',
  },
];

function stubSeedFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes('club-config.json')) {
        return { ok: true, json: async () => mockConfig };
      }
      if (url.includes('venues.json')) {
        return { ok: true, json: async () => mockVenues };
      }
      if (url.includes('teams.json')) {
        return { ok: true, json: async () => mockTeams };
      }
      if (url.includes('ties.json')) {
        return { ok: true, json: async () => mockTies };
      }
      return { ok: false, status: 404 };
    }),
  );
}

function expectBefore(earlier: HTMLElement, later: HTMLElement) {
  expect(
    earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
}

describe('sortScheduleTies (chronological ascending, descending only for Beendet)', () => {
  it('sorts completed ties descending (Dec -> Nov -> Sep) with teamId tie-breaker', () => {
    const completed = mockTies.filter((t) => t.status === 'completed');
    const sorted = sortScheduleTies(completed, 'completed');
    expect(sorted.map((t) => t.id)).toEqual([
      'tie-bvm1-dec',
      'tie-bvm7-dec',
      'tie-bvm7-nov',
      'tie-bvm7-sep',
    ]);
  });

  it('sorts upcoming ties ascending (Jan -> Feb -> Mar)', () => {
    const upcoming = mockTies.filter((t) => t.status === 'scheduled');
    const sorted = sortScheduleTies(upcoming, 'upcoming');
    expect(sorted.map((t) => t.id)).toEqual([
      'tie-bvm7-jan',
      'tie-bvm7-feb',
      'tie-bvm1-mar',
    ]);
  });

  it('sorts all/home/away in pure chronological ascending order (Sep -> Nov -> Dec -> Jan -> Feb -> Mar)', () => {
    const sortedAll = sortScheduleTies(mockTies, 'all');
    expect(sortedAll.map((t) => t.id)).toEqual([
      'tie-bvm7-sep',
      'tie-bvm7-nov',
      'tie-bvm1-dec',
      'tie-bvm7-dec',
      'tie-bvm7-jan',
      'tie-bvm7-feb',
      'tie-bvm1-mar',
    ]);
  });
});

describe('SchedulePage context-aware sorting UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.location.hash = '';
  });

  it('shows completed BVM 7 matches latest-first (Dezember 2026 before September 2026)', async () => {
    stubSeedFetch();
    window.location.hash = '#/spielplan?team=bvm-7&status=completed';
    render(<App />);

    const decMatch = await screen.findByText(/Opponent December/i);
    const novMatch = screen.getByText(/Opponent November/i);
    const sepMatch = screen.getByText(/Opponent September/i);
    expectBefore(decMatch, novMatch);
    expectBefore(novMatch, sepMatch);

    const decHeading = screen.getByRole('heading', { name: /19\. Dezember/i });
    const sepHeading = screen.getByRole('heading', { name: /12\. September/i });
    expectBefore(decHeading, sepHeading);
  });

  it('shows upcoming matches ascending (Januar -> Februar -> März)', async () => {
    stubSeedFetch();
    window.location.hash = '#/spielplan?status=upcoming';
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Opponent January/i)).toBeInTheDocument();
    });
    expectBefore(
      screen.getByText(/Opponent January/i),
      screen.getByText(/Opponent February/i),
    );
    expectBefore(
      screen.getByText(/Opponent February/i),
      screen.getByText(/Opponent March/i),
    );
  });

  it('shows Heim and Auswärts in pure chronological ascending order', async () => {
    stubSeedFetch();
    window.location.hash = '#/spielplan?venue=home';
    const { unmount } = render(<App />);

    const homeJan = await screen.findByText(/Opponent January/i);
    const earlierHome = screen.queryByRole('button', {
      name: /Frühere Spiele/i,
    });
    if (earlierHome) fireEvent.click(earlierHome);
    const homeSep = screen.getByText(/Opponent September/i);
    const homeDec = screen.getByText(/Opponent SameTime BVM1/i);
    expectBefore(homeSep, homeDec);
    expectBefore(homeDec, homeJan);
    unmount();

    window.location.hash = '#/spielplan?venue=away';
    render(<App />);
    const awayFeb = await screen.findByText(/Opponent February/i);
    const earlierAway = screen.queryByRole('button', {
      name: /Frühere Spiele/i,
    });
    if (earlierAway) fireEvent.click(earlierAway);
    const awayNov = screen.getByText(/Opponent November/i);
    const awayDec = screen.getByText(/Opponent December/i);
    const awayMar = screen.getByText(/Opponent March/i);
    expectBefore(awayNov, awayDec);
    expectBefore(awayDec, awayFeb);
    expectBefore(awayFeb, awayMar);
  });
});
