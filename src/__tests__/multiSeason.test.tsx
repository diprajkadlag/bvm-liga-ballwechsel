import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import {
  getStoredCaptainPinToken,
  isCaptainSessionUnlocked,
  setCaptainSessionUnlocked,
  verifyCaptainPinWithToken,
} from '../services/auth/pinAuth';
import {
  LocalStorageAdapter,
  getSeasonStorageKey,
} from '../services/data/localAdapter';
import type { Tie } from '../types/domain';
import { assetUrl, resolveFetchUrl } from '../utils/assetUrl';
import { DEMO_CLUB_CONFIG } from './helpers/leagueFixtures';

const seasonsManifest = [
  { id: '2026-27', label: 'Saison 2026/27', shortLabel: '2026/27', status: 'active' },
  { id: '2025-26', label: 'Saison 2025/26', shortLabel: '2025/26', status: 'archived' },
];

const clubConfig = {
  clubName: '1. BV Mülheim',
  clubFullName: '1. Badminton-Verein Mülheim an der Ruhr e. V.',
  season: '2026/27',
  enableYouthCategory: false,
  privacy: { playerNameMode: 'full' },
  pinAuth: DEMO_CLUB_CONFIG.pinAuth,
};

const venues = [
  {
    id: 'ludwig-wolker',
    name: 'Sporthalle',
    street: 'Ludwig-Wolker-Str. 35',
    postalCode: '45468',
    city: 'Mülheim an der Ruhr',
  },
];

const teams26 = [
  {
    id: 'bvm-7',
    number: 7,
    name: '1. BV Mülheim 7',
    shortName: 'BVM 7',
    category: 'senioren',
    season: '2026/27',
    division: 'Kreisliga Nord 1',
    scoringFormat: 'nrw-8-21',
    defaultVenueId: 'ludwig-wolker',
    roster: [],
  },
];

const teams25 = [{ ...teams26[0]!, season: '2025/26' }];

const ties26: Tie[] = [
  {
    id: '2026-27-bvm-7-md1',
    season: '2026/27',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 1,
    scheduledAt: '2027-01-23T18:00:00+01:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'Active Opponent 26/27',
    opponentName: 'Active Opponent 26/27',
    venueId: 'ludwig-wolker',
    status: 'scheduled',
    tieWalkover: null,
    disciplines: [],
    revision: 1,
    updatedAt: '2026-12-20T12:00:00+01:00',
  },
];

const ties25: Tie[] = [
  {
    id: '2025-26-bvm-7-md05',
    season: '2025/26',
    teamId: 'bvm-7',
    category: 'senioren',
    matchday: 5,
    scheduledAt: '2026-03-14T18:00:00+01:00',
    isHome: true,
    homeTeamName: '1. BV Mülheim 7',
    awayTeamName: 'Archived Opponent 25/26',
    opponentName: 'Archived Opponent 25/26',
    venueId: 'ludwig-wolker',
    status: 'completed',
    tieWalkover: null,
    disciplines: [
      {
        code: '1HD',
        homePlayers: ['Lukas Weber', 'Ralf H.'],
        awayPlayers: ['Stefan Becker', 'Thomas Braun'],
        sets: [
          { home: 21, away: 14 },
          { home: 21, away: 16 },
        ],
        outcome: 'completed',
      },
    ],
    revision: 1,
    updatedAt: '2026-03-14T21:00:00+01:00',
  },
];

function stubMultiSeasonFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes('seasons.json')) {
        return { ok: true, json: async () => seasonsManifest };
      }
      if (url.includes('club-config.json')) {
        return { ok: true, json: async () => clubConfig };
      }
      if (url.includes('/2025-26/venues.json')) {
        return { ok: true, json: async () => venues };
      }
      if (url.includes('/2025-26/teams.json')) {
        return { ok: true, json: async () => teams25 };
      }
      if (url.includes('/2025-26/ties.json')) {
        return { ok: true, json: async () => ties25 };
      }
      if (url.includes('/2026-27/venues.json')) {
        return { ok: true, json: async () => venues };
      }
      if (url.includes('/2026-27/teams.json')) {
        return { ok: true, json: async () => teams26 };
      }
      if (url.includes('/2026-27/ties.json')) {
        return { ok: true, json: async () => ties26 };
      }
      return { ok: false, status: 404 };
    }),
  );
}

describe('Multi-season archive, assetUrl portability & remembered PIN', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.location.hash = '';
  });

  it('resolves assetUrl and resolveFetchUrl portably for subpath and root domains', () => {
    expect(assetUrl('data/seasons.json', './')).toBe('./data/seasons.json');
    expect(assetUrl('/club-logo.png', '/bvm-liga/')).toBe(
      '/bvm-liga/club-logo.png',
    );
    expect(assetUrl('./sw.js', '/')).toBe('/sw.js');
    expect(assetUrl('club-logo.png', '')).toBe('./club-logo.png');
    expect(resolveFetchUrl('data/seasons.json', './')).toContain(
      'data/seasons.json',
    );
  });

  it('namespaces localStorage by seasonId and blocks writes to archived seasons', async () => {
    expect(getSeasonStorageKey('2026-27')).toBe('bvm_ballw_data_2026-27');
    expect(getSeasonStorageKey('2025-26')).toBe('bvm_ballw_data_2025-26');

    const adapter = new LocalStorageAdapter();
    await expect(
      adapter.saveTie(ties25[0]!, '2025-26', 'archived'),
    ).rejects.toThrow(/schreibgeschützt/i);

    const impRes = await adapter.importTiesJson(
      JSON.stringify(ties25),
      ties25,
      '2025-26',
      'archived',
    );
    expect(impRes.result.ok).toBe(false);
    expect(impRes.result.error).toMatch(/schreibgeschützt/i);
  });

  it('keeps the captain token over a browser restart when rememberDevice is enabled', async () => {
    const token = (await verifyCaptainPinWithToken('2026', DEMO_CLUB_CONFIG))!;
    setCaptainSessionUnlocked(true, { rememberDevice: true, pinToken: token });
    expect(isCaptainSessionUnlocked()).toBe(true);
    expect(getStoredCaptainPinToken()).toBe(token);

    // Simulating browser restart (sessionStorage cleared, localStorage kept)
    sessionStorage.clear();
    expect(isCaptainSessionUnlocked()).toBe(true);
    expect(getStoredCaptainPinToken()).toBe(token);

    // Explicit lock clears both sessionStorage and localStorage
    setCaptainSessionUnlocked(false);
    expect(isCaptainSessionUnlocked()).toBe(false);
    expect(getStoredCaptainPinToken()).toBeNull();
  });

  it('switches between active 2026/27 and archived 2025/26, showing Saisonrückblick and read-only lock', async () => {
    // The live page shows the next match only while it is still to come
    vi.useFakeTimers({
      toFake: ['Date'],
      now: new Date('2027-01-20T12:00:00+01:00'),
    });
    stubMultiSeasonFetch();
    window.location.hash = '#/live';
    render(<App />);

    expect(
      await screen.findByText(/Active Opponent 26\/27/i),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    const switcher = screen.getByLabelText('Saison wählen');
    await user.selectOptions(switcher, '2025-26');

    await waitFor(() => {
      expect(screen.getByText('Saisonrückblick')).toBeInTheDocument();
    });
    expect(screen.getByText('Archiv, nur zum Lesen')).toBeInTheDocument();
    expect(
      screen.getByText(/Alle Mannschaften, Saison 2025\/26/i),
    ).toBeInTheDocument();
    expect(screen.queryByText('Heute kein Spiel')).not.toBeInTheDocument();
    expect(screen.getByText(/Archived Opponent 25\/26/i)).toBeInTheDocument();

    // Open archived match and confirm read-only strip + PDF export still enabled
    await user.click(screen.getByText(/Archived Opponent 25\/26/i));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Alle 8 Spiele' }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText('Archiv, nur zum Lesen')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Live-Eingabe/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Spielbericht als PDF/i }),
    ).toBeEnabled();
  });
});
