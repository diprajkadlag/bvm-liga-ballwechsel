import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeedbackEntrySchema } from '../domain/schemas';
import { CaptainAuthProvider } from '../context/CaptainAuthContext';
import { LeagueDataProvider } from '../context/LeagueDataContext';
import { PwaInstallProvider } from '../context/PwaInstallContext';
import { FeedbackPage } from '../pages/FeedbackPage';
import {
  FEEDBACK_LOCAL_KEY,
  formatOpenFeedbackForChat,
  submitFeedback,
  subscribeFeedback,
} from '../services/feedback/feedbackService';
import type { FeedbackEntry } from '../types/feedback';

// Force zero-network Local Mode inside unit tests
vi.mock('../services/data/firebaseAdapter', async (importOriginal) => {
  const mod =
    await importOriginal<typeof import('../services/data/firebaseAdapter')>();
  return {
    ...mod,
    getFirebaseEnvConfig: () => null,
  };
});

describe('Feedback schema, chat formatter & FeedbackPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates FeedbackEntrySchema bounds strictly', () => {
    const valid = FeedbackEntrySchema.safeParse({
      id: 'fb-1',
      authorName: 'Lukas',
      category: 'bug',
      area: 'Spielbericht / PDF',
      message: 'PDF-Button reagiert langsam.',
      status: 'open',
      createdAt: '2026-12-27T17:00:00Z',
    });
    expect(valid.success).toBe(true);

    expect(
      FeedbackEntrySchema.safeParse({
        id: 'fb-2',
        authorName: '',
        category: 'bug',
        message: 'Test message',
        status: 'open',
        createdAt: '2026-12-27T17:00:00Z',
      }).success,
    ).toBe(false);

    expect(
      FeedbackEntrySchema.safeParse({
        id: 'fb-3',
        authorName: 'Max',
        category: 'bug',
        message: 'Hi',
        status: 'open',
        createdAt: '2026-12-27T17:00:00Z',
      }).success,
    ).toBe(false);

    expect(
      FeedbackEntrySchema.safeParse({
        id: 'fb-4',
        authorName: 'Max',
        category: 'invalid',
        message: 'Valid length text',
        status: 'open',
        createdAt: '2026-12-27T17:00:00Z',
      }).success,
    ).toBe(false);
  });

  it('formats only open feedback grouped cleanly for chat', () => {
    const entries: FeedbackEntry[] = [
      {
        id: '1',
        authorName: 'Anna',
        category: 'bug',
        area: 'Spielplan',
        message: 'Filter springt kurz',
        status: 'open',
        createdAt: '2026-12-27T17:00:00Z',
      },
      {
        id: '2',
        authorName: 'Jonas',
        category: 'suggestion',
        message: 'Darkmode als Standard',
        status: 'done',
        createdAt: '2026-12-27T17:01:00Z',
      },
      {
        id: '3',
        authorName: 'Klara',
        category: 'improvement',
        message: 'Schrift auf Handy etwas größer',
        status: 'open',
        createdAt: '2026-12-27T17:02:00Z',
      },
    ];
    const md = formatOpenFeedbackForChat(entries);
    expect(md).toContain('Fehler / Bugs (1)');
    expect(md).toContain('**Anna** [Spielplan]: Filter springt kurz');
    expect(md).toContain('Verbesserungen (1)');
    expect(md).not.toContain('Jonas');
  });

  it('submits public feedback, displays it in the board, and filters by category', async () => {
    localStorage.setItem(
      FEEDBACK_LOCAL_KEY,
      JSON.stringify([
        {
          id: 'fb-existing',
          authorName: 'Heiko',
          category: 'praise',
          area: 'Allgemein',
          message: 'Sieht super aus!',
          status: 'open',
          createdAt: '2026-12-27T16:00:00Z',
        },
      ]),
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => [],
      })),
    );

    render(
      <PwaInstallProvider>
        <LeagueDataProvider>
          <CaptainAuthProvider>
            <FeedbackPage />
          </CaptainAuthProvider>
        </LeagueDataProvider>
      </PwaInstallProvider>,
    );

    expect(await screen.findByText('Sieht super aus!')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(
      within(screen.getByRole('group', { name: 'Kategorie' })).getByRole(
        'button',
        { name: 'Fehler' },
      ),
    );
    await user.type(screen.getByLabelText(/Dein Name/i), 'Dipraj');
    await user.type(
      screen.getByLabelText(/Was können wir verbessern/i),
      'Test-Meldung für den Bugfilter',
    );
    await user.click(
      screen.getByRole('button', { name: /Feedback absenden/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByText('Test-Meldung für den Bugfilter'),
      ).toBeInTheDocument();
    });

    // Filter to Fehler only -> praise entry should disappear
    const filterGroup = screen.getByRole('group', { name: /Feedback filtern/i });
    const bugFilterBtn = Array.from(filterGroup.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Fehler',
    )!;
    await user.click(bugFilterBtn);

    await waitFor(() => {
      expect(screen.queryByText('Sieht super aus!')).not.toBeInTheDocument();
    });
    expect(
      screen.getByText('Test-Meldung für den Bugfilter'),
    ).toBeInTheDocument();
  });

  it('keeps feedback locally and returns meta cleanly in Local Mode without spurious unsyncedIds', async () => {
    const res = await submitFeedback({
      authorName: 'TestUser',
      category: 'suggestion',
      area: 'Live',
      message: 'Offline-sicher speichern',
    });
    expect(res.ok).toBe(true);
    expect(res.source).toBe('local');
    expect(res.entry?.authorName).toBe('TestUser');

    let capturedMeta: { source: string; unsyncedIds: string[] } | undefined;
    const unsub = subscribeFeedback((_entries, _source, meta) => {
      capturedMeta = meta;
    });
    unsub();

    expect(capturedMeta?.source).toBe('local');
    expect(capturedMeta?.unsyncedIds).toEqual([]);
  });

  it('renders the concise Häufige Fragen help section with expandable answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => [],
      })),
    );

    render(
      <PwaInstallProvider>
        <LeagueDataProvider>
          <CaptainAuthProvider>
            <FeedbackPage />
          </CaptainAuthProvider>
        </LeagueDataProvider>
      </PwaInstallProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Häufige Fragen' }),
    ).toBeInTheDocument();

    const helpAside = screen
      .getByRole('heading', { name: 'Häufige Fragen' })
      .closest('aside')!;
    const faqButtons = within(helpAside).getAllByRole('button');
    expect(faqButtons).toHaveLength(7);

    // First question is expanded by default, others collapsed
    expect(faqButtons[0]).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(helpAside).getByText(/markiere sie oben rechts mit dem Stern/i),
    ).toBeVisible();

    const user = userEvent.setup();
    const captainBtn = within(helpAside).getByRole('button', {
      name: 'Wie trage ich als Kapitän ein Ergebnis ein?',
    });
    expect(captainBtn).toHaveAttribute('aria-expanded', 'false');
    await user.click(captainBtn);
    expect(captainBtn).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(helpAside).getByText(/gib die Team-PIN ein/i),
    ).toBeVisible();

    const pdfBtn = within(helpAside).getByRole('button', {
      name: 'Wie erstelle und unterschreibe ich den Spielbericht als PDF?',
    });
    await user.click(pdfBtn);
    expect(pdfBtn).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(helpAside).getByText(/beide Mannschaftsführer nacheinander/i),
    ).toBeVisible();

    await user.click(captainBtn);
    expect(captainBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      within(helpAside).queryByText(/gib die Team-PIN ein/i),
    ).not.toBeInTheDocument();
  });
});
