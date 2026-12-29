import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { hashCaptainToken } from '../services/auth/captainCode';
import { setCaptainSessionUnlocked } from '../services/auth/pinAuth';
import { DEFAULT_SEASON_ID } from '../services/data/localAdapter';
import { RIGHT_KEY, WRONG_KEY, cloud } from './helpers/fakeFirestore';
import {
  DEMO_CLUB_CONFIG,
  makeTie,
  stubLeagueFetch,
} from './helpers/leagueFixtures';

vi.mock(
  'firebase/app',
  async () => (await import('./helpers/fakeFirestore')).fakeApp,
);
vi.mock(
  'firebase/firestore',
  async () => (await import('./helpers/fakeFirestore')).fakeFirestore,
);

DEMO_CLUB_CONFIG.pinAuth.defaultPinHash = hashCaptainToken(RIGHT_KEY);

const TIE = makeTie();
const LINK_PATH = `private_guest_tokens/${DEFAULT_SEASON_ID}__${TIE.id}`;
const CHECKING = /^Der Link wird geprüft/;

const isLinkOpen = () => cloud.docs.get(LINK_PATH)?.active === true;

function openMatch(query = '') {
  window.location.hash = `#/match/${TIE.id}${query}`;
  render(<App />);
  return userEvent.setup();
}

async function openMatchAsCaptain() {
  setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
  const user = openMatch();
  await screen.findByRole('region', { name: 'Kapitän-Steuerung' });
  return user;
}

const linkButton = () =>
  screen.getByRole('button', { name: /^Gegner-Link/ });

const openLinkDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(linkButton());
  return screen.findByRole('dialog', { name: 'Gegner-Link für Aufstellung' });
};

const closeLink = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: /^Gegner-Link sperren/ }));

const getOnline = () =>
  act(async () => {
    cloud.goOnline();
    window.dispatchEvent(new Event('online'));
  });

beforeEach(() => {
  cloud.reset();
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'x');
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'x');
  stubLeagueFetch({ ties: [TIE] });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('The link for the opponent with the database', () => {
  it('does not say that an open link is closed before the database answers', async () => {
    const captain = await openMatchAsCaptain();
    await openLinkDialog(captain);
    const link = screen.getByLabelText<HTMLInputElement>('Link für den Gegner');
    const token = link.value.split('guestLineup=')[1];
    expect(isLinkOpen()).toBe(true);

    // The phone of the opponent
    cleanup();
    localStorage.clear();
    setCaptainSessionUnlocked(false);
    cloud.isOffline = true;
    openMatch(`?guestLineup=${token}`);
    expect(await screen.findByText(CHECKING)).toBeVisible();
    expect(screen.queryByText(/nicht mehr aktiv/)).toBeNull();

    await getOnline();
    expect(
      await screen.findByRole('button', { name: 'Aufstellung absenden' }),
    ).toBeVisible();
    expect(screen.queryByText(CHECKING)).toBeNull();
  });

  it('says that a link is closed after the database answered', async () => {
    openMatch('?guestLineup=UnknownToken');
    expect(
      await screen.findByText('Dieser Gegner-Link ist nicht mehr aktiv'),
    ).toBeVisible();
  });

  it('waits for reception, and the dialog says so', async () => {
    const user = await openMatchAsCaptain();
    cloud.isOffline = true;
    const dialog = await openLinkDialog(user);
    expect(dialog).toHaveTextContent('Link ist noch nicht aktiv.');
    expect(isLinkOpen()).toBe(false);

    await getOnline();
    await waitFor(() => expect(dialog).toHaveTextContent('Link ist aktiv'));
    expect(isLinkOpen()).toBe(true);
  });

  it.each([
    ['without reception', () => void (cloud.isOffline = true)],
    [
      'with a refused PIN',
      () => setCaptainSessionUnlocked(true, { pinToken: WRONG_KEY }),
    ],
  ])('says that the link is still open %s', async (_reason, breakConnection) => {
    const user = await openMatchAsCaptain();
    await openLinkDialog(user);
    breakConnection();
    await closeLink(user);
    expect(
      await screen.findByText(/^Der Gegner-Link ist noch offen/),
    ).toBeVisible();
    expect(isLinkOpen()).toBe(true);

    setCaptainSessionUnlocked(true, { pinToken: RIGHT_KEY });
    await getOnline();
    await waitFor(() => expect(isLinkOpen()).toBe(false));
  });

  it('closes the link at the end of the match', async () => {
    const user = await openMatchAsCaptain();
    await openLinkDialog(user);
    await user.click(screen.getByRole('button', { name: 'Schließen' }));
    await user.click(screen.getByRole('button', { name: 'Beendet' }));
    await user.click(screen.getByRole('button', { name: 'Ja, beenden' }));
    await waitFor(() => expect(isLinkOpen()).toBe(false));
    expect(linkButton()).not.toHaveTextContent('Aktiv');
  });

  it('a refused reset keeps the link and the entries', async () => {
    const user = await openMatchAsCaptain();
    await openLinkDialog(user);
    await user.click(screen.getByRole('button', { name: 'Schließen' }));
    setCaptainSessionUnlocked(true, { pinToken: WRONG_KEY });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: /^Weitere Optionen/ }));
    await user.click(
      screen.getByRole('button', { name: 'Begegnung zurücksetzen' }),
    );
    expect(
      await screen.findByText(/^Zurücksetzen nicht möglich/),
    ).toBeVisible();
    expect(isLinkOpen()).toBe(true);
    expect(linkButton()).toHaveTextContent('Aktiv');
  });
});

it('says how many entries are not sent yet before it empties the storage', async () => {
  const user = await openMatchAsCaptain();
  cloud.isOffline = true;
  await user.click(screen.getByRole('button', { name: 'Live' }));
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await user.click(screen.getByRole('button', { name: /^Weitere Optionen/ }));
  await user.click(screen.getByRole('button', { name: 'Zwischenspeicher leeren' }));
  expect(confirm).toHaveBeenCalledWith(
    expect.stringContaining(
      'Noch nicht gesendete Eingaben gehen dabei verloren (Anzahl: 1).',
    ),
  );
  await getOnline();
  await waitFor(() =>
    expect(
      cloud.docs.get(`seasons/${DEFAULT_SEASON_ID}/ties/${TIE.id}`),
    ).toMatchObject({ status: 'live' }),
  );
});
