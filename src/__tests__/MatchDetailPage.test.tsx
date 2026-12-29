import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { DEMO_CLUB_CONFIG } from './helpers/leagueFixtures';

const mockConfig = {
  clubName: '1. BV Mülheim',
  clubFullName: '1. Badminton-Verein Mülheim an der Ruhr e. V.',
  season: '2026/27',
  featuredTeamId: 'bvm-7',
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
    id: 'bvm-7',
    number: 7,
    name: '1. BV Mülheim 7',
    shortName: 'BVM 7',
    category: 'senioren',
    isFeatured: true,
    season: '2026/27',
    division: 'Kreisliga Nord 1',
    scoringFormat: 'nrw-8-21',
    defaultVenueId: 'westenergie',
    roster: [
      { id: 'p1', firstName: 'Lukas', lastName: 'Weber', gender: 'm' },
      { id: 'p2', firstName: 'Laura', lastName: 'Schulz', gender: 'w' },
    ],
  },
];

const mockTies = [
  {
    id: '2026-27-bvm-7-md04',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 4,
    scheduledAt: '2026-12-12T18:00:00+01:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'Bottroper BG 3',
    opponentName: 'Bottroper BG 3',
    venueId: 'westenergie',
    status: 'completed',
    tieWalkover: null,
    disciplines: [
      {
        code: '1HD',
        homePlayers: ['Lukas Weber', 'Max Richter'],
        awayPlayers: ['Stefan Becker', 'Thomas Braun'],
        sets: [
          { home: 21, away: 14 },
          { home: 21, away: 16 },
        ],
        outcome: 'completed',
      },
    ],
    revision: 1,
    updatedAt: '2026-12-12T21:00:00+01:00',
  },
];

describe('MatchDetailPage & Captain PIN unlock flow', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.location.hash = '';
  });

  it('renders the 8-discipline scorecard and unlocks Captain mode with demo PIN 2026', async () => {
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

    window.location.hash = '#/match/2026-27-bvm-7-md04';
    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Alle 8 Spiele' }),
      ).toBeInTheDocument();
    });

    expect(screen.getAllByText('1. HD').length).toBeGreaterThan(0);
    expect(screen.getAllByText('GD').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: /Spielbericht als PDF/i }),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Live-Eingabe/i }));
    const pinInput = await screen.findByLabelText(/Team-PIN/i);
    await user.type(pinInput, '2026');
    await user.click(screen.getByRole('button', { name: /Entsperren/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('region', { name: 'Kapitän-Steuerung' }),
      ).toBeInTheDocument();
    });
  });
});
