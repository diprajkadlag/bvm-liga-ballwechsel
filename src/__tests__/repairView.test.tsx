import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { hashCaptainToken } from '../services/auth/captainCode';
import { setCaptainSessionUnlocked } from '../services/auth/pinAuth';
import { subscribeFeedback } from '../services/feedback/feedbackService';
import type { Team, Tie } from '../types/domain';
import { RIGHT_KEY, cloud } from './helpers/fakeFirestore';
import {
  DEMO_CLUB_CONFIG,
  disciplinesWith,
  makeTeam,
  makeTie,
  sets,
  stubLeagueFetch,
} from './helpers/leagueFixtures';

vi.mock('../services/feedback/feedbackService', { spy: true });
vi.mock(
  'firebase/app',
  async () => (await import('./helpers/fakeFirestore')).fakeApp,
);
vi.mock(
  'firebase/firestore',
  async () => (await import('./helpers/fakeFirestore')).fakeFirestore,
);

const NOW = '2027-01-10T12:00:00+01:00';
let scrollY = 0;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
  scrollY = 0;
  Object.defineProperty(window, 'scrollY', {
    configurable: true,
    get: () => scrollY,
  });
  window.scrollTo = vi.fn((options?: ScrollToOptions | number) => {
    if (typeof options === 'object') scrollY = options.top ?? 0;
  }) as typeof window.scrollTo;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

function openPage(
  hash: string,
  ties: Tie[] = [makeTie()],
  teams?: Team[],
  now = NOW,
) {
  vi.setSystemTime(new Date(now));
  stubLeagueFetch({ ties, teams });
  window.location.hash = hash;
  return render(<App />);
}

const manyTies = Array.from({ length: 60 }, (_, i) =>
  makeTie({
    id: `match-${i}`,
    opponentName: `Gegner ${i}`,
    awayTeamName: `Gegner ${i}`,
    scheduledAt: new Date(Date.UTC(2027, 0, 11 + i, 16)).toISOString(),
  }),
);
const matchCount = () => document.querySelectorAll('[data-state]').length;

describe('Long schedule', () => {
  it.each(['karten', 'liste'])(
    'shows the first matches first, and soon all of them (%s)',
    async (view) => {
      openPage(`#/spielplan?view=${view}`, manyTies);
      await screen.findAllByText('Gegner 0');
      expect(matchCount()).toBeLessThan(30);
      await waitFor(() => expect(matchCount()).toBe(60));
    },
  );

  it('shows one weekend at a time with weekend navigation (wochenende)', async () => {
    openPage('#/spielplan?view=wochenende', manyTies);
    await screen.findAllByText('Gegner 0');
    expect(matchCount()).toBeLessThan(30);
    const strip = screen.getByRole('group', { name: 'Wochenende wählen' });
    expect(within(strip).getAllByRole('button').length).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole('button', { name: 'Nächstes Wochenende' }));
    expect(screen.queryByText('Gegner 0')).not.toBeInTheDocument();
    expect(matchCount()).toBeGreaterThan(0);
  });

  it('is complete when somebody prints at once', async () => {
    openPage('#/spielplan', manyTies);
    // The print comes in the same moment in which the first match appears
    let printed = 0;
    const observer = new MutationObserver(() => {
      if (printed > 0 || matchCount() === 0) return;
      window.dispatchEvent(new Event('beforeprint'));
      printed = matchCount();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await waitFor(() => expect(printed).toBeGreaterThan(0));
    observer.disconnect();
    expect(printed).toBe(60);
  });
});

describe('Change of the page', () => {
  it('starts a new page at its top and returns to the old place after "back"', async () => {
    openPage('#/spielplan', manyTies);
    await waitFor(() => expect(matchCount()).toBe(60));
    scrollY = 6000;
    fireEvent.scroll(window);

    fireEvent.click(
      screen.getByRole('link', {
        name: /BVM\s+7 gegen Gegner\s+40/,
      }),
    );
    await screen.findByRole('heading', {
      level: 1,
      name: /BVM\s+7 gegen Gegner\s+40/,
    });
    expect(scrollY).toBe(0);

    act(() => window.history.back());
    await screen.findByRole('heading', { name: 'Spielplan' });
    // Enough cards are there at once, so nobody sees another part of the list
    expect(matchCount()).toBeGreaterThanOrEqual(28);
    expect(scrollY).toBe(6000);
  });

  it('gives the window a name and moves the focus into the new page', async () => {
    openPage('#/teams');
    await screen.findByRole('heading', { name: 'Mannschaften' });
    expect(document.title).toBe('Mannschaften · BVM Liga');

    fireEvent.click(screen.getAllByRole('link', { name: 'Spielplan' })[0]!);
    await screen.findByRole('heading', { name: 'Spielplan' });
    expect(document.title).toBe('Spielplan · BVM Liga');
    expect(screen.getByRole('main', { name: 'Spielplan' })).toHaveFocus();
  });

  it('stays at the same place when only a filter changes', async () => {
    openPage('#/spielplan', manyTies);
    await waitFor(() => expect(matchCount()).toBe(60));
    scrollY = 250;
    fireEvent.scroll(window);
    fireEvent.click(screen.getByRole('button', { name: 'Heim' }));
    await waitFor(() => expect(window.location.hash).toContain('venue=home'));
    expect(scrollY).toBe(250);
  });
});

describe('A favourite team and a link to another team', () => {
  const teams = [
    makeTeam({ id: 'bvm-5', number: 5, name: '1. BV Mülheim 5', shortName: 'BVM 5' }),
    makeTeam({
      id: 'bvm-m4',
      number: 4,
      name: '1. BV Mülheim M4',
      shortName: 'BVM M4',
      category: 'jugend',
    }),
  ];
  const result = {
    status: 'completed' as const,
    officialHeadlineScore: { home: 5, away: 3 },
    scheduledAt: '2026-12-12T17:00:00+01:00',
  };
  const ties = [
    makeTie({ id: 'senior-1', teamId: 'bvm-5', ...result }),
    makeTie({ id: 'senior-2', teamId: 'bvm-5', ...result }),
    makeTie({ id: 'youth-1', teamId: 'bvm-m4', category: 'jugend', ...result }),
  ];
  beforeEach(() => localStorage.setItem('bvm_ballw_my_team_v1', 'bvm-m4'));

  it('shows the matches of the team in the link', async () => {
    openPage('#/spielplan?team=bvm-5', ties, teams);
    expect(await screen.findByText(/BVM 5, 2 Spiele/)).toBeInTheDocument();
  });

  it('shows all matches when the team does not play in this season', async () => {
    openPage('#/spielplan?team=bvm-m9&cat=all', ties, teams);
    expect(await screen.findByText(/Alle Teams, 3 Spiele/)).toBeInTheDocument();
  });

  it('shows the results of all teams after "Alle" and "Alle Ergebnisse"', async () => {
    openPage('#/live', ties, teams);
    fireEvent.click(await screen.findByRole('button', { name: 'Alle' }));
    fireEvent.click(screen.getByRole('link', { name: 'Alle Ergebnisse' }));
    expect(
      await screen.findByText(/Alle Teams, beendet, 3 Spiele/),
    ).toBeInTheDocument();
  });
});

describe('Archive', () => {
  const old = makeTie({
    id: '2025-26-bvm-7-m9',
    awayTeamName: 'Alter Gegner 1',
    opponentName: 'Alter Gegner 1',
  });

  function openWithArchive(hash: string) {
    const { fetchMock } = stubLeagueFetch({ ties: [makeTie()] });
    const season = (id: string, status: string) => ({
      id,
      label: `Saison ${id}`,
      shortLabel: id,
      status,
    });
    const files: Record<string, unknown> = {
      'seasons.json': [season('2026-27', 'active'), season('2025-26', 'archived')],
      '2025-26/ties.json': [old],
    };
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const name = Object.keys(files).find((f) => String(input).includes(f));
      return name
        ? { ok: true, status: 200, json: async () => files[name] }
        : fetchMock(input);
    });
    window.location.hash = hash;
    return render(<App />);
  }

  it('finds a match without the season in the address', async () => {
    openWithArchive('#/match/2025-26-bvm-7-m9');
    expect(await screen.findByText('Alter Gegner 1')).toBeInTheDocument();
    expect(window.location.hash).toBe('#/match/2025-26-bvm-7-m9?season=2025-26');
  });

  it.each(['impressum', 'datenschutz'])('stays open after the page %s', async (page) => {
    openWithArchive(`#/${page}?season=2025-26`);
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'Zurück zu Live' }),
      ).toHaveAttribute('href', '#/live?season=2025-26'),
    );
  });
});

describe('Team names', () => {
  const won = { status: 'completed' as const, officialHeadlineScore: { home: 5, away: 3 } };
  const MATCHDAY = '2027-01-16T19:00:00+01:00';

  // The number at the end tells the teams apart, so no view may cut it
  it.each([
    ['Live, matchday', '#/live', MATCHDAY, [makeTie({ status: 'live' })], true],
    ['Live, last results', '#/live', '2027-01-20T12:00:00+01:00', [makeTie(won)], false],
    ['Liste', '#/spielplan?view=liste', NOW, [makeTie()], true],
    ['Wochenende', '#/spielplan?view=wochenende', NOW, [makeTie()], false],
  ])('are never cut (%s)', async (_view, hash, now, ties, showsOwnText) => {
    openPage(hash, ties, undefined, now);
    const names = [
      ...(await screen.findAllByText('Tbd. Osterfeld 2')),
      ...(showsOwnText ? screen.getAllByText('BVM 7') : []),
    ];
    for (const name of names) expect(name.closest('.truncate')).toBeNull();
  });
});

describe('A match that is "Beendet" without any result', () => {
  const AFTER = '2027-01-20T12:00:00+01:00';
  const ties = [makeTie({ status: 'completed' })];

  it('is no defeat on the Live page', async () => {
    openPage('#/live', ties, undefined, AFTER);
    const list = (await screen.findByText('Letzte Ergebnisse')).closest('section')!;
    expect(list).toHaveTextContent('Offen');
    expect(list).toHaveTextContent('– : –');
    expect(list).not.toHaveTextContent('Niederlage');
  });

  it.each(['karten', 'liste', 'wochenende'])('is "Offen" (%s)', async (view) => {
    openPage(`#/spielplan?view=${view}`, ties, undefined, AFTER);
    const [opponent] = await screen.findAllByText('Tbd. Osterfeld 2');
    const card = opponent!.closest('[data-state]')!;
    expect(card).toHaveTextContent('Offen');
    expect(card).not.toHaveTextContent(/Anstehend|0\s?:\s?0/);
  });
});

describe('Match page', () => {
  it('says "Offen" when a match is long over and has no result', async () => {
    openPage('#/match/2026-27-bvm-7-m100', undefined, undefined, '2027-01-20T12:00:00+01:00');
    await screen.findByRole('heading', {
      level: 1,
      name: /BVM\s+7 gegen Tbd\. Osterfeld\s+2/,
    });
    expect(screen.queryByText('Geplant')).not.toBeInTheDocument();
    expect(screen.getAllByText('Offen').length).toBeGreaterThan(0);
  });

  it('marks an absent pair of a decided game without saying "Offen"', async () => {
    const disciplines = disciplinesWith({
      '2HD': {
        homePlayers: ['Anton Alt', 'Ben Beck'],
        sets: sets('21:0', '21:0'),
        outcome: 'home_walkover_win',
      },
    });
    openPage('#/match/2026-27-bvm-7-m100', [
      makeTie({ status: 'completed', disciplines }),
    ]);
    const row = (await screen.findByText('Anton Alt')).closest('li')!;
    expect(within(row).getByText('Nicht angetreten')).toBeInTheDocument();
    expect(within(row).queryByText('Offen')).not.toBeInTheDocument();
  });

  it('breaks a very long word, so the page is not wider than the phone', async () => {
    const name = 'N'.repeat(60);
    const note = 'B'.repeat(60);
    openPage('#/match/2026-27-bvm-7-m100', [
      makeTie({ disciplines: disciplinesWith({ '1HE': { homePlayers: [name], note } }) }),
    ]);
    expect((await screen.findByText(name)).closest('.bw-disc-side')).not.toBeNull();
    expect(screen.getByText(note)).toHaveClass('bw-disc-note');
  });

  it('says "Kopiert" only when the address was copied', async () => {
    vi.stubGlobal('navigator', {
      ...window.navigator,
      onLine: true,
      userAgent: '',
      clipboard: { writeText: () => Promise.reject(new Error('blocked')) },
    });
    const prompt = vi.fn();
    vi.stubGlobal('prompt', prompt);
    openPage('#/match/2026-27-bvm-7-m100');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Adresse kopieren' }),
    );
    await waitFor(() => expect(prompt).toHaveBeenCalled());
    expect(screen.queryByText(/kopiert/i)).not.toBeInTheDocument();
  });
});

describe('Live page', () => {
  const today = makeTie();

  it('does not call a match active before it starts', async () => {
    openPage('#/live', [today], undefined, '2027-01-16T09:00:00+01:00');
    expect(
      await screen.findByRole('heading', { name: 'Heutiger Spieltag' }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 Begegnung heute')).toBeInTheDocument();
  });

  it('counts the running matches and the other ones of today', async () => {
    openPage(
      '#/live',
      [makeTie({ status: 'live' }), makeTie({ id: 'later' })],
      undefined,
      '2027-01-16T18:00:00+01:00',
    );
    expect(
      await screen.findByText('1 aktive Begegnung heute · 1 weitere'),
    ).toBeInTheDocument();
  });

  it('knows the new day when the app stayed open over night', async () => {
    openPage('#/live', [today], undefined, '2027-01-16T23:50:00+01:00');
    await screen.findByRole('heading', { name: 'Heutiger Spieltag' });
    vi.setSystemTime(new Date('2027-01-17T08:00:00+01:00'));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByText('Heute kein Spiel')).toBeInTheDocument();
  });
});

describe('Team menu with the keyboard', () => {
  it('moves with the arrows and gives the focus back (#/spielplan)', async () => {
    openPage('#/spielplan');
    const button = await screen.findByRole('button', {
      name: 'Mannschaft filtern',
    });
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'End' });
    const last = screen.getAllByRole('option').at(-1)!;
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(button).toHaveFocus();

    fireEvent.click(button);
    fireEvent.click(screen.getAllByRole('option').at(-1)!);
    expect(button).toHaveFocus();
    expect(button).toHaveAccessibleName('Mannschaft filtern: 1. BV Mülheim 7');
  });

  it('lets the visitor pick "Mein Team" directly on the team page (#/teams)', async () => {
    openPage('#/teams');
    fireEvent.click(await screen.findByRole('button', { name: /BVM 7/ }));
    const star = await screen.findByRole('button', { name: 'Mein Team' });
    expect(star).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(star);
    expect(star).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('bvm_ballw_my_team_v1')).toBe('bvm-7');
  });
});

describe('Calendar', () => {
  it('leaves a month that has no match after a filter', async () => {
    openPage('#/spielplan?view=kalender', [
      makeTie(),
      makeTie({
        id: 'played',
        status: 'completed',
        officialHeadlineScore: { home: 5, away: 3 },
        scheduledAt: '2026-11-14T17:00:00+01:00',
      }),
    ]);
    expect((await screen.findAllByText(/Januar 2027/)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Beendet' }));
    expect((await screen.findAllByText(/November 2026/)).length).toBeGreaterThan(0);
  });
});

describe('Footer', () => {
  it('takes the stamp of turnier.de only from official matches', async () => {
    openPage('#/live', [
      makeTie({ syncSource: 'github-sync', updatedAt: '2027-01-09T21:30:00Z' }),
      makeTie({ id: 'own', syncSource: 'local', updatedAt: '2027-01-10T09:00:00Z' }),
    ]);
    expect(
      await screen.findByText('Stand von dbv.turnier.de: Sa 9. Jan, 22.30 Uhr'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/täglich gegen 7:00 und 22:30 Uhr, sonntags auch gegen 20:30 Uhr/),
    ).toBeInTheDocument();
  });

  it('opens the help also when the feedback page is already open', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    openPage('#/feedback');
    await screen.findByRole('heading', { name: 'Häufige Fragen' });
    scrollY = 3000;
    expect(scrollIntoView).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'Anleitung' }));
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
  });
});

describe('Help page', () => {
  it('uses text-only concise help without unsized pictures, so jumping to #hilfe does not shift', async () => {
    openPage('#/feedback');
    const heading = await screen.findByRole('heading', {
      name: 'Häufige Fragen',
    });
    const help = heading.closest('aside');
    expect(help).toHaveAttribute('id', 'hilfe');
    expect(help!.querySelectorAll('img')).toHaveLength(0);
    expect(within(help!).getAllByRole('button').length).toBeGreaterThanOrEqual(7);
  });
});

describe('Captain without internet', () => {
  const first = makeTie();
  const second = makeTie({
    id: 'second-match',
    awayTeamName: 'Zweiter Gegner',
    opponentName: 'Zweiter Gegner',
  });
  const setLive = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Live' }));

  beforeEach(() => {
    cloud.reset();
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'x');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'x');
    DEMO_CLUB_CONFIG.pinAuth.defaultPinHash = hashCaptainToken(RIGHT_KEY);
    setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    setCaptainSessionUnlocked(false);
  });

  it('reads in the green bar that the entries wait and are sent later', async () => {
    openPage(`#/match/${first.id}`, [first, second]);
    const bar = await screen.findByText(/^Kapitän-Modus aktiv/);
    cloud.isOffline = true;
    await setLive();
    await waitFor(() =>
      expect(bar).toHaveTextContent(
        'Kein Internet: 1 Eintrag wartet hier und wird später gesendet.',
      ),
    );

    act(() => {
      window.location.hash = `#/match/${second.id}`;
    });
    await screen.findAllByText('Zweiter Gegner');
    await setLive();
    await waitFor(() =>
      expect(bar).toHaveTextContent(
        'Kein Internet: 2 Einträge warten hier und werden später gesendet.',
      ),
    );

    await act(async () => {
      cloud.goOnline();
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(bar).toHaveTextContent(/^Kapitän-Modus aktiv/));
  });
});

describe('Feedback board that the database refuses', () => {
  it('says it in plain words, the technical reason goes to the console', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(subscribeFeedback).mockImplementationOnce((show) => {
      show([], 'rules_needed', {
        source: 'rules_needed',
        unsyncedIds: [],
        lastError: 'permission-denied',
      });
      return () => undefined;
    });
    openPage('#/feedback');
    expect(
      await screen.findByText(/nimmt gerade keine Einträge an/),
    ).toBeInTheDocument();
    expect(screen.getByText('Nicht verbunden')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Rules|permission|Firebase Console/);
    expect(warn).toHaveBeenCalledWith(expect.any(String), 'permission-denied');
    warn.mockRestore();
  });
});
