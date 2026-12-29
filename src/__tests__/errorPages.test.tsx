import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { AppErrorBoundary } from '../components/layout/AppErrorBoundary';
import { makeTie, stubLeagueFetch } from './helpers/leagueFixtures';

// Like a page that the server deleted with the last release
vi.mock('../pages/FeedbackPage', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

const BROKEN_PAGE = 'Diese Seite konnte nicht geladen werden';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.location.hash = '';
});

describe('Error page instead of a white page', () => {
  it('appears when a page of the app cannot be loaded', async () => {
    stubLeagueFetch();
    window.location.hash = '#/feedback';
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: BROKEN_PAGE }),
    ).toBeInTheDocument();
  });

  function renderBrokenPage() {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, hash: '#/live', reload });
    const BrokenPage = () => {
      throw new Error('Test');
    };
    render(
      <AppErrorBoundary>
        <BrokenPage />
      </AppErrorBoundary>,
    );
    return { reload, user: userEvent.setup() };
  }

  it('loads the same page again', async () => {
    const { reload, user } = renderBrokenPage();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Meistens hilft es, die App neu zu laden.',
    );
    await user.click(screen.getByRole('button', { name: 'Neu laden' }));
    expect(reload).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe('#/live');
  });

  it('opens the start page', async () => {
    const { reload, user } = renderBrokenPage();
    await user.click(screen.getByRole('button', { name: 'Zur Startseite' }));
    expect(reload).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe('#/teams');
  });

  it('says it when the device is offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderBrokenPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Du bist offline');
  });

  it('shows the page as usual when nothing fails', () => {
    render(<AppErrorBoundary>Tabelle</AppErrorBoundary>);
    expect(screen.getByText('Tabelle')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Match data cannot be loaded', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('says it when the device is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    stubLeagueFetch().failing.add('ties.json');
    window.location.hash = '#/spielplan';
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Du bist offline');
  });

  it.each([
    ['Live', '#/live', 'Heute kein Spiel'],
    ['Teams', '#/teams', 'Mannschaften'],
    ['Spielplan', '#/spielplan', 'In den Kalender'],
    ['match page', '#/match/2026-27-bvm-7-m100', 'Aufstellung'],
  ])('%s: says it and loads again on a tap', async (_page, hash, content) => {
    vi.useFakeTimers({
      toFake: ['Date'],
      now: new Date('2027-01-10T12:00:00+01:00'),
    });
    const { failing } = stubLeagueFetch({ ties: [makeTie()] });
    failing.add('ties.json');
    window.location.hash = hash;
    render(<App />);

    const card = await screen.findByRole('alert');
    expect(card).toHaveTextContent('Spieldaten konnten nicht geladen werden');
    // The technical reason is only for the developer
    expect(card).not.toHaveTextContent(/json|HTTP/);
    expect(warn).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringMatching(/ties\.json .*HTTP 500/),
    );
    expect(screen.queryByText(content)).not.toBeInTheDocument();

    failing.clear();
    await userEvent.click(
      within(card).getByRole('button', { name: 'Erneut versuchen' }),
    );
    expect((await screen.findAllByText(content)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the error card when the second try fails too', async () => {
    const { failing, fetchMock } = stubLeagueFetch();
    failing.add('club-config.json');
    window.location.hash = '#/spielplan';
    render(<App />);
    await screen.findByRole('alert');
    fetchMock.mockClear();
    await userEvent.click(
      screen.getByRole('button', { name: 'Erneut versuchen' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Meistens hilft ein neuer Versuch.',
    );
    expect(fetchMock).toHaveBeenCalled();
  });
});
