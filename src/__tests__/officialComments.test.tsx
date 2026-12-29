import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { load } from 'cheerio';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mergeMatchComments,
  parseIncidentNote,
  parseMatchComments,
  withoutContactData,
  // @ts-expect-error ESM Node script without .d.ts declaration
} from '../../scripts/sync-schedule.mjs';
import { OfficialCommentList } from '../components/match/OfficialCommentList';
import { TieListCard } from '../components/schedule/TieListCard';
import { TieMatchCard } from '../components/schedule/TieMatchCard';
import { LeagueDataProvider } from '../context/LeagueDataContext';
import { OfficialCommentsProvider } from '../context/OfficialCommentsContext';
import { SeasonCommentsSchema } from '../domain/schemas';
import { collectTieNotes } from '../domain/tieNotes';
import type { SeasonComments, Tie } from '../types/domain';
import {
  disciplinesWith,
  makeTie,
  readPublicData,
  stubLeagueFetch,
} from './helpers/leagueFixtures';

/** Same structure as the comment table of a match page on dbv.turnier.de */
function matchPage(rows: string[][]): string {
  return `
    <table class="ruler"><caption>Tabelle</caption><tbody>
      <tr><td></td><td>Kein Kommentar</td><td>x</td><td>Do 08.10.2026 21:53</td></tr>
    </tbody></table>
    <table class="ruler">
      <caption>
        Kommentar
      </caption>
      <thead><tr><td></td><td>Nachricht</td><td>Benutzer</td><td>Zeitpunkt Eintrag</td></tr></thead>
      <tbody>${rows
        .map(
          ([text, author, date, time]) =>
            `<tr><td></td><td width="500">${text}</td><td><a href="#">${author}</a></td><td>${date} <span class="time">${time}</span></td></tr>`,
        )
        .join('')}</tbody>
    </table>`;
}

const parse = (...rows: string[][]) => parseMatchComments(load(matchPage(rows)));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Comments on the official match page', () => {
  it('reads text, author and German time in the order of the page', () => {
    expect(
      parse(
        ['Bestätigt.', 'Britta Werz (A)', 'So 13.12.2026', '18:25'],
        ['Verlegung auf 14 Uhr', '1. BC Herten', 'Do 23.07.2026', '17:21'],
      ),
    ).toEqual([
      {
        text: 'Bestätigt.',
        author: 'Britta Werz',
        postedAt: '2026-12-13T18:25:00+01:00',
      },
      {
        text: 'Verlegung auf 14 Uhr',
        author: '1. BC Herten',
        postedAt: '2026-07-23T17:21:00+02:00',
      },
    ]);
  });

  it('keeps line breaks and drops only the empty space around them', () => {
    const [comment] = parse([
      ' HD1  Müller 21-7 \n HD2 Meier<br>Gruß\n\n\n\nAnna ',
      'BV RW Wesel',
      'Sa 05.12.2026',
      '08:35',
    ]);
    expect(comment.text).toBe('HD1 Müller 21-7\nHD2 Meier\nGruß\n\nAnna');
  });

  it('leaves phone numbers and e-mail addresses on the official site', () => {
    const [comment] = parse([
      'Fragen an max.muster@example.org oder 0208 1234567. Neuer Termin: 13.02.2027 - 17h, 21-18 21-17',
      'Club',
      'Sa 05.12.2026',
      '08:35',
    ]);
    expect(comment.text).toBe(
      'Fragen an [E-Mail siehe turnier.de] oder [Telefon siehe turnier.de]. Neuer Termin: 13.02.2027 - 17h, 21-18 21-17',
    );
  });

  it('skips a row without text and a page without comments', () => {
    expect(parse(['', 'Club', 'Sa 05.12.2026', '08:35'])).toEqual([]);
    expect(parseMatchComments(load('<table><tr><td>x</td></tr></table>'))).toEqual(
      [],
    );
  });
});

describe('Remark in the head of the official match page', () => {
  const page = (retired: string, incidents: string) =>
    load(`<table>
      <tr><th>Spielaufgabe (Disziplin, Namen, Spielstand bei Aufgabe, Nichtantritt):</th><td> ${retired} </td></tr>
      <tr><th>weitere 'Besondere Vorkommnisse' lt. Original-Spielbericht:</th><td>${incidents}</td></tr>
    </table>`);

  it('prefers the retirement and falls back to the other remarks', () => {
    expect(parseIncidentNote(page('Aufgabe im DE', 'Licht defekt'))).toBe(
      'Aufgabe im DE',
    );
    expect(parseIncidentNote(page('-', 'Aufgabe Bauer (HE1)'))).toBe(
      'Aufgabe Bauer (HE1)',
    );
    expect(parseIncidentNote(page('', '-'))).toBe('');
  });
});

describe('Comments of an earlier run', () => {
  const comment = (text: string) => ({ text, author: 'Club', postedAt: 'x' });
  const ties = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('stay only when the page was not readable this time', () => {
    expect(
      mergeMatchComments(
        { a: [comment('old')], b: [comment('old')], c: [comment('old')], gone: [comment('old')] },
        { a: [comment('new')] },
        ties,
        (tie: { id: string }) => tie.id === 'b',
      ),
    ).toEqual({ a: [comment('new')], b: [comment('old')] });
  });
});

describe('Remarks of a match in words', () => {
  it('names a remark for several disciplines only once', () => {
    const text = 'Aufgabe durch Paul S. vor dem 2. HE und dem GD';
    const tie = makeTie({
      disciplines: disciplinesWith({
        '2HE': { note: text },
        DE: { note: '  ' },
        GD: { note: text },
        DD: { note: 'Kampflos (Gast nicht angetreten)' },
      }),
    });
    expect(collectTieNotes(tie)).toEqual([
      'DD: Kampflos (Gast nicht angetreten)',
      `2. HE, GD: ${text}`,
    ]);
  });

  it('starts with the walkover of the whole match', () => {
    expect(
      collectTieNotes(makeTie({ tieWalkover: 'away_walkover_win' })),
    ).toEqual(['Kampflos für Tbd. Osterfeld 2 (0:8)']);
  });
});

describe.each(['2026-27', '2025-26'])('Published comments of %s', (season) => {
  const data = SeasonCommentsSchema.parse(
    readPublicData(`${season}/comments.json`),
  );
  const ties = readPublicData(`${season}/ties.json`) as Tie[];
  const all = Object.values(data.comments).flat();

  it('belong to known matches and stand newest first', () => {
    const ids = new Set(ties.map((t) => t.id));
    expect(Object.keys(data.comments).filter((id) => !ids.has(id))).toEqual([]);
    for (const list of Object.values(data.comments)) {
      const times = list.map((c) => Date.parse(c.postedAt));
      expect(times).toEqual([...times].sort((a, b) => b - a));
    }
  });

  it('contain no e-mail address and no phone number, like the notes of the matches', () => {
    const texts = [
      ...all.flatMap((c) => [c.text, c.author]),
      ...ties.flatMap((t) => t.disciplines.map((d) => d.note ?? '')),
    ];
    expect(texts.filter((text) => withoutContactData(text) !== text)).toEqual([]);
  });
});

describe('Comments in the app', () => {
  const NOTE =
    'Aufgabe DE (Heim) vor dem Spiel aus gesundheitlichen Gründen, siehe Spielbericht.';
  const tie = makeTie({
    status: 'completed',
    disciplines: disciplinesWith({
      DE: { outcome: 'home_retired', note: NOTE },
    }),
  });
  const COMMENTS: SeasonComments = {
    matchUrl: 'https://dbv.turnier.de/sport/teammatch.aspx?id=ABC&match=',
    comments: {
      [tie.id]: [
        {
          text: 'Erste Zeile\nZweite Zeile',
          author: 'Britta Werz',
          postedAt: '2026-12-05T08:35:00+01:00',
        },
        {
          text: 'Verlegung auf 14 Uhr',
          author: '1. BV Mülheim',
          postedAt: '2026-07-23T17:21:00+02:00',
        },
      ],
    },
  };

  function renderWithData(ui: React.ReactNode, comments?: SeasonComments) {
    const { fetchMock } = stubLeagueFetch({ ties: [tie] });
    const serveSeason = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input) =>
      comments && String(input).includes('comments.json')
        ? { ok: true, status: 200, json: async () => comments }
        : serveSeason(input),
    );
    render(
      <MemoryRouter>
        <LeagueDataProvider>
          <OfficialCommentsProvider>{ui}</OfficialCommentsProvider>
        </LeagueDataProvider>
      </MemoryRouter>,
    );
    return fetchMock;
  }

  it('the card shows a long remark in full and opens the comments', async () => {
    const user = userEvent.setup();
    renderWithData(<TieMatchCard tie={tie} />, COMMENTS);

    const remark = screen.getByText(`DE: ${NOTE}`);
    expect(remark).not.toHaveClass('truncate');

    const toggle = await screen.findByRole('button', {
      name: '2 Kommentare auf turnier.de',
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Verlegung auf 14 Uhr')).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    const [text, source] = within(items[0]!).getAllByText(/./, {
      selector: 'p',
    });
    expect(text?.textContent).toBe('Erste Zeile\nZweite Zeile');
    expect(text).toHaveClass('bw-sp-comment-text');
    expect(source).toHaveTextContent('Britta Werz, Sa 5. Dez, 8.35 Uhr');
    expect(
      screen.getByRole('link', { name: 'Begegnung auf turnier.de öffnen' }),
    ).toHaveAttribute('href', `${COMMENTS.matchUrl}100`);
  });

  it('"Details" opens the comments together with the disciplines', async () => {
    const user = userEvent.setup();
    renderWithData(<TieMatchCard tie={tie} />, COMMENTS);
    await screen.findByRole('button', { name: /Kommentare/ });

    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByText('Verlegung auf 14 Uhr')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Weniger' }));
    expect(screen.queryByText('Verlegung auf 14 Uhr')).not.toBeInTheDocument();
  });

  it('the list counts remarks and comments', async () => {
    renderWithData(<TieListCard tie={tie} />, COMMENTS);
    expect(
      await screen.findByTitle('3 Kommentare und Hinweise'),
    ).toHaveTextContent('3');
  });

  const commentsAreRequested = (fetchMock: ReturnType<typeof renderWithData>) =>
    waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) =>
          String(url).includes('2026-27/comments.json'),
        ),
      ).toBe(true),
    );

  it('a season without comments shows no empty block', async () => {
    await commentsAreRequested(renderWithData(<TieMatchCard tie={tie} />));
    expect(
      screen.queryByRole('button', { name: /Kommentar/ }),
    ).not.toBeInTheDocument();
  });

  it('has no link when the match number is unknown', async () => {
    await commentsAreRequested(
      renderWithData(<OfficialCommentList tieId="own-match" />, COMMENTS),
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
