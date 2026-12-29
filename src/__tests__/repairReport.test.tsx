import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jsPDF } from 'jspdf';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchReportModal } from '../components/report/MatchReportModal';
import { SignatureScreen } from '../components/report/SignatureScreen';
import {
  EMPTY_REPORT_DETAILS,
  buildIncidentText,
  buildReportContent,
  toReportName,
  type ReportContent,
} from '../domain/matchReport';
import type { Signature } from '../domain/signature';
import { renderMatchReport } from '../services/pdf/matchReportPdf';
import { createReportFile } from '../services/report/createReportFile';
import {
  getReportState,
  loadReport,
  removeReport,
  reportStorageKey,
} from '../services/report/reportStorage';
import type { DisciplineMatch, Team, Tie, Venue } from '../types/domain';
import { buildSingleTieIcs } from '../utils/icsExport';
import { copyText, shareOrCopyLink } from '../utils/shareLink';
import {
  HOME_HALL,
  disciplinesWith,
  makeTeam,
  makeTie,
  sets,
} from './helpers/leagueFixtures';

const TEAM = makeTeam({ groupCode: 'O19-N1-KL', groupNumber: '065' });
const DOUBLE: Partial<DisciplineMatch> = {
  homePlayers: ['Eva Beispiel', 'Max Muster'],
  awayPlayers: ['Lena Probe', 'Ole Test'],
  sets: sets('21:8', '21:19'),
  outcome: 'completed',
};
const SINGLE = { ...DOUBLE, homePlayers: ['Max Muster'], awayPlayers: ['Ole Test'] };
const PLAYED = makeTie({
  status: 'completed',
  scheduledAt: '2026-12-19T18:00:00+01:00',
  disciplines: disciplinesWith({
    '1HD': DOUBLE, '2HD': DOUBLE, DD: DOUBLE, GD: DOUBLE,
    '1HE': SINGLE, '2HE': SINGLE, '3HE': SINGLE, DE: SINGLE,
  }),
});
const withDiscipline = (code: string, change: Partial<DisciplineMatch>): Tie => ({
  ...PLAYED,
  disciplines: PLAYED.disciplines.map((d) =>
    d.code === code ? { ...d, ...change } : d,
  ),
});
const contentOf = (tie: Tie) =>
  buildReportContent({ tie, team: TEAM, venue: HOME_HALL });

describe('Names in the report', () => {
  it('keeps all words of a last name together', () => {
    expect(toReportName('Pedro Miguel da Costa Lima')).toBe(
      'da Costa Lima, Pedro Miguel',
    );
  });
});

describe('Text for "Besondere Vorkommnisse"', () => {
  const retired = (change: Partial<DisciplineMatch>) =>
    buildIncidentText(withDiscipline('GD', { outcome: 'home_retired', ...change }));
  const NAMES = 'Aufgabe durch Eva Beispiel / Max Muster (Heim)';
  const OFFICIAL = 'Spielaufgabe durch Eva Beispiel beim Spielstand von 11:14';

  // The rules of the federation ask for the name, the match and the score
  it.each([
    ['', `${NAMES} beim Stand von 11:14 im 1. Satz`],
    ['Aufgabe bei 11:14', `${NAMES} beim Stand von 11:14 im 1. Satz`],
    ['Verletzung am Knie', `${NAMES} beim Stand von 11:14 im 1. Satz. Verletzung am Knie`],
    ['Mixed, Eva Beispiel, 11:14', `${NAMES} beim Stand von 11:14 im 1. Satz. Mixed, Eva Beispiel, 11:14`],
    [OFFICIAL, OFFICIAL],
  ])('has name and score of a retirement, note "%s"', (note, text) => {
    expect(retired({ sets: sets('11:14'), note })).toBe(`* GD: ${text}`);
  });

  it('has the score of a retirement between two sets', () => {
    expect(retired({ sets: sets('21:14') })).toBe(
      `* GD: ${NAMES} nach dem 1. Satz (21:14)`,
    );
    expect(retired({ sets: sets('21:14'), homePlayers: ['', ''] })).toBe(
      '* GD: Aufgabe Heim nach dem 1. Satz (21:14)',
    );
  });

  it('prints one note for several matches only once', () => {
    const note = 'Halle um 20 Uhr geschlossen';
    const tie = withDiscipline('GD', { outcome: 'home_retired', sets: [], note });
    tie.disciplines = tie.disciplines.map((d) =>
      d.code === 'DE' ? { ...d, outcome: 'home_retired', sets: [], note } : d,
    );
    expect(buildIncidentText(tie)).toBe(
      `* DE: Aufgabe durch Max Muster (Heim); * GD: ${NAMES}; * DE, * GD: ${note}`,
    );
  });

  it('adds a later retirement to an early remark of the captain', () => {
    const details = {
      ...EMPTY_REPORT_DETAILS,
      incidents: 'Beginn erst 17:20 Uhr',
      knownIncidents: buildIncidentText(PLAYED),
    };
    const later = withDiscipline('DE', { outcome: 'home_retired', sets: sets('3:5') });
    expect(buildIncidentText(PLAYED, TEAM, details)).toBe('Beginn erst 17:20 Uhr');
    expect(buildIncidentText(later, TEAM, details)).toBe(
      'Beginn erst 17:20 Uhr; * DE: Aufgabe durch Max Muster (Heim) beim Stand von 3:5 im 1. Satz',
    );
  });
});

it('marks only the sets that nobody played', () => {
  const tie = withDiscipline('DE', { outcome: 'away_retired', sets: sets('21:14') });
  const row = contentOf(tie).rows.find(({ code }) => code === 'DE')!;
  expect(row.sets.map((set) => Boolean(set.credited))).toEqual([false, true]);
});

describe('PDF', () => {
  interface PdfText {
    text: string;
    bold: boolean;
    size: number;
    page: number;
    y: number;
  }
  function readPdf(content: ReportContent) {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: false });
    renderMatchReport(doc, content, { footer: 'Fuß der Seite' });
    const boldFont = String(doc.setFont('helvetica', 'bold').getFont().id);
    const texts: PdfText[] = [];
    let [font, size, y, page] = ['', 0, 0, 0];
    for (const m of doc.output().matchAll(
      /(\/MediaBox)|\/(F\d+) ([\d.]+) Tf|[\d.]+ ([\d.]+) Td|\(((?:\\.|[^\\)])*)\) Tj/g,
    )) {
      if (m[1]) page += 1;
      else if (m[2]) [font, size] = [m[2], Number(m[3])];
      else if (m[4]) y = Number(m[4]);
      else texts.push({ text: m[5]!.replace(/\\(.)/g, '$1'), bold: font === boldFont, size, page, y });
    }
    return { texts, pages: doc.getNumberOfPages() };
  }
  const long = (length: number) => 'Die Halle war zu kalt und zu dunkel. '.repeat(length);

  it('prints the winner bold, also when the other side has more points', () => {
    const { texts } = readPdf(
      contentOf(withDiscipline('DE', { sets: sets('21:19', '3:21', '21:19') })),
    );
    const isBold = (text: string) => texts.find((t) => t.text === text)?.bold;
    expect([isBold('45'), isBold('59')]).toEqual([true, false]);
  });

  it('keeps a protest readable, and moves a long one to the next page', () => {
    const protest = (protestReason: string) =>
      readPdf({ ...contentOf(PLAYED), protestReason, protestTime: '17:45' });
    const short = protest(long(4).slice(0, 156));
    expect(short.pages).toBe(1);
    const lines = short.texts.filter(({ text }) => text.includes('Halle war'));
    expect(lines).not.toHaveLength(0);
    for (const { size } of lines) expect(size).toBeGreaterThanOrEqual(6.5);

    const { pages, texts } = protest(long(10));
    expect(pages).toBe(2);
    expect(texts.find(({ page, text }) => page === 2 && text.includes('Halle war'))).toBeDefined();
  });

  it('starts a new page before a text reaches the lower edge', () => {
    const { pages, texts } = readPdf({ ...contentOf(PLAYED), incidents: long(250) });
    expect(pages).toBeGreaterThan(2);
    const footer = Math.max(...texts.filter((t) => t.text.startsWith('Fu')).map((t) => t.y));
    const lines = texts.filter(({ page, text }) => page > 1 && text.includes('Halle war'));
    for (const { y } of lines) expect(y).toBeGreaterThan(footer);
  });

  it('shows a question mark for a letter that the font does not have', () => {
    const { texts } = readPdf(contentOf(withDiscipline('DE', { awayPlayers: ['Анна Ли'] })));
    expect(texts.map(({ text }) => text)).toContain('??, ????');
  });

  it('has form fields that the PDF viewer of Chrome can read', async () => {
    const file = await createReportFile(makeTie(), contentOf(makeTie()));
    const reader = new FileReader();
    reader.readAsBinaryString(file);
    await waitFor(() => expect(reader.readyState).toBe(FileReader.DONE));
    const fields = String(reader.result).split('endobj').filter((part) => part.includes('/FT /Tx'));
    expect(fields.length).toBeGreaterThan(100);
    // Chrome ignores a field with a (compressed) stream
    expect(fields.filter((field) => field.includes('stream'))).toEqual([]);
  });
});

const PAD = { width: 600, height: 300 };
/** jsdom knows neither pointer events nor the size of an element. */
class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.pointerType = init.pointerType ?? 'touch';
  }
}

describe('With the dialog and the pad', () => {
  let isSure = true;
  const confirm = vi.fn(() => isSure);

  beforeEach(() => {
    isSure = true;
    confirm.mockClear();
    Object.assign(document.defaultView!, { PointerEvent: TestPointerEvent });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly notify: (entries: unknown[]) => void) {}
        observe() {
          this.notify([{ contentRect: PAD }]);
        }
        disconnect() {}
      },
    );
    vi.stubGlobal('confirm', confirm);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(0, 0, PAD.width, PAD.height),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Object.assign(PAD, { width: 600, height: 300 });
  });

  type Point = [x: number, y: number];
  const LINE: Point[] = [[60, 150], [200, 60], [340, 240], [480, 120]];
  const touch = (
    type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel',
    [clientX, clientY]: Point,
    pointerId = 1,
    pointerType = 'touch',
  ) =>
    fireEvent[type](screen.getByTestId('signature-pad'), {
      clientX, clientY, pointerId, pointerType, button: 0,
    });
  const draw = (pointerId = 1, pointerType = 'touch') => {
    touch('pointerDown', LINE[0]!, pointerId, pointerType);
    for (const point of LINE.slice(1)) touch('pointerMove', point, pointerId, pointerType);
    touch('pointerUp', LINE.at(-1)!, pointerId, pointerType);
  };

  describe('Signature pad', () => {
    const openPad = () => {
      const onDone = vi.fn<(signature: Signature) => void>();
      const onCancel = vi.fn();
      const { unmount } = render(
        <SignatureScreen role="Mannschaftsführer" teamName="Team" summary="5 : 3" onDone={onDone} onCancel={onCancel} />,
      );
      const finish = () => {
        const button = screen.getByRole('button', { name: 'Fertig' });
        expect(button).toBeEnabled();
        fireEvent.click(button);
        return onDone.mock.lastCall![0].strokes;
      };
      return { finish, onCancel, unmount };
    };

    it('takes the signature while a thumb rests on the glass', () => {
      const { finish } = openPad();
      touch('pointerDown', [10, 280], 7);
      draw(8);
      touch('pointerMove', [12, 281], 7);
      touch('pointerUp', [12, 281], 7);
      expect(finish()).toEqual([[0.2, 0.5, 0.6667, 0.2, 1.1333, 0.8, 1.6, 0.4]]);
    });

    it('takes the pen and not the hand next to it', () => {
      const { finish } = openPad();
      touch('pointerDown', [500, 280], 7);
      touch('pointerMove', [560, 200], 7);
      draw(8, 'pen');
      touch('pointerDown', [560, 280], 9);
      touch('pointerMove', [400, 280], 9);
      touch('pointerUp', [400, 280], 9);
      expect(finish()).toHaveLength(1);
    });

    it('forgets a touch that the phone takes back', () => {
      const { finish } = openPad();
      touch('pointerDown', [500, 200], 7);
      touch('pointerMove', [560, 280], 7);
      touch('pointerCancel', [560, 280], 7);
      draw(8);
      expect(finish()).toHaveLength(1);
    });

    it('asks before it throws away a signature', () => {
      const { onCancel } = openPad();
      const cancel = screen.getByRole('button', { name: 'Abbrechen' });
      draw();
      isSure = false;
      fireEvent.click(cancel);
      expect(confirm).toHaveBeenCalledWith('Unterschrift verwerfen?');
      expect(onCancel).not.toHaveBeenCalled();
      isSure = true;
      fireEvent.click(cancel);
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it('stores the same size on a phone and on a tablet', () => {
      const phone = openPad();
      draw();
      const strokes = phone.finish();
      phone.unmount();
      Object.assign(PAD, { width: 1200, height: 1100 });
      const tablet = openPad();
      draw();
      expect(tablet.finish()).toEqual(strokes);
    });
  });

  describe('Report dialog', () => {
    const show = (tie: Tie, head: { team?: Team; venue?: Venue } = { team: TEAM, venue: HOME_HALL }) => {
      const ui = (current: Tie) => (
        <MatchReportModal tie={current} {...head} rostersByTeamId={new Map()} onClose={vi.fn()} />
      );
      const { rerender } = render(ui(tie));
      return { change: (next: Tie) => rerender(ui(next)) };
    };
    const incidents = () => screen.getByLabelText('Besondere Vorkommnisse');
    const button = (name: string | RegExp) => screen.getByRole('button', { name });
    const sign = async (name: string) => {
      const count = screen.queryAllByRole('img', { name: /^Unterschrift/ }).length;
      await userEvent.click(screen.getAllByRole('button', { name }).at(-1)!);
      draw();
      await userEvent.click(button('Fertig'));
      await waitFor(() =>
        expect(screen.getAllByRole('img', { name: /^Unterschrift/ })).toHaveLength(count + 1),
      );
    };
    const signBoth = async () => {
      await sign('Heim unterschreiben');
      await sign('Gast unterschreiben');
    };
    const reportScore = () =>
      screen
        .getByRole('dialog', { name: 'Spielbericht' })
        .querySelector<HTMLElement>('.bw-report-score')!;
    const slots = () => {
      const { signed, protestSignatures } = loadReport(PLAYED.id);
      return Object.keys({ ...signed?.signatures, ...protestSignatures });
    };

    it('names the fields that are still empty', () => {
      show(withDiscipline('DE', { homePlayers: [''] }), {});
      expect(
        screen.getByText(/Es fehlt noch: Gruppenbezeichnung, Staffel-Nr\., Austragungsstätte, Namen \(DE\)\./),
      ).toBeVisible();
    });

    it('prints no names for a match that does not take place', () => {
      const cancelled: Tie = { ...PLAYED, status: 'cancelled' };
      show(cancelled);
      expect(screen.getByText(/Dieses Spiel findet nicht statt/)).toBeVisible();
      for (const tie of [cancelled, { ...PLAYED, tieWalkover: 'home_walkover_win' as const }]) {
        const names = contentOf(tie).rows.flatMap(({ home, away }) => [...home, ...away]);
        expect(names.filter(Boolean)).toEqual([]);
      }
    });

    it('asks before it deletes a signature', async () => {
      show(PLAYED);
      await sign('Heim unterschreiben');
      isSure = false;
      await userEvent.click(button('Unterschrift Heim löschen'));
      expect(confirm).toHaveBeenCalledWith('Unterschrift Heim (1. BV Mülheim 7) löschen?');
      expect(slots()).toEqual(['home']);
    });

    it('shows the signed text and keeps the signatures when the match changes', async () => {
      const { change } = show(PLAYED);
      await signBoth();
      change(withDiscipline('DE', { outcome: 'home_retired', sets: sets('3:5') }));
      expect(incidents()).toHaveValue('');
      isSure = false;
      await userEvent.click(button(/Neue Daten übernehmen/));
      expect(slots()).toEqual(['home', 'away']);
    });

    it('takes the signatures for a protest before the first match', async () => {
      const before = makeTie({ ...PLAYED, status: 'scheduled', disciplines: disciplinesWith({}) });
      const { change } = show(before);
      await userEvent.click(button('Protestvorbehalt (nur bei einem Protest)'));
      fireEvent.change(screen.getByLabelText('Protestgrund'), { target: { value: 'Halle zu kalt' } });
      fireEvent.change(screen.getByLabelText('Uhrzeit'), { target: { value: '17:45' } });
      await sign('Protest Heim unterschreiben');
      await sign('Protest Gast unterschreiben');
      expect(slots()).toEqual(['protestHome', 'protestAway']);
      expect(screen.getByLabelText('Protestgrund')).toBeDisabled();
      expect(incidents()).toBeEnabled();

      change(PLAYED);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(reportScore()).toHaveTextContent('8:0');
      expect(reportScore()).toBeVisible();
      await userEvent.click(button('Heim unterschreiben'));
      draw();
      await userEvent.click(button('Fertig'));
      await waitFor(() => expect(slots()).toContain('home'));

      change(withDiscipline('DE', { sets: sets('1:21', '1:21') }));
      await userEvent.click(button(/Neue Daten übernehmen/));
      expect(slots()).toEqual(['protestHome', 'protestAway']);
    });

    it('does not delete signatures from a second window of the browser', async () => {
      show(PLAYED);
      const signature = { strokes: [[0, 0, 1, 1]], signedAt: '2026-12-19T21:00:00Z' };
      const other = {
        details: EMPTY_REPORT_DETAILS,
        signed: { content: contentOf(PLAYED), fingerprint: 'x', signatures: { home: signature, away: signature } },
      };
      localStorage.setItem(reportStorageKey(PLAYED.id), JSON.stringify(other));
      fireEvent.change(screen.getByLabelText(/Ersatzspieler/), { target: { value: 'Mia Ersatz' } });
      expect(slots()).toEqual(['home', 'away']);
      expect(within(screen.getByRole('dialog')).getAllByRole('img', { name: /^Unterschrift/ })).toHaveLength(2);
    });

    it('tells the match page when signatures belong to an old result', async () => {
      const state = (tie: Tie) => getReportState({ tie, team: TEAM, venue: HOME_HALL });
      show(PLAYED);
      await sign('Heim unterschreiben');
      expect(state(PLAYED)).toBe('open');
      await sign('Gast unterschreiben');
      expect(state(PLAYED)).toBe('signed');
      expect(state(withDiscipline('DE', { sets: sets('1:21', '1:21') }))).toBe('changed');
      removeReport(PLAYED.id);
      expect(state(PLAYED)).toBe('open');
    });
  });
});

describe('Links, texts and calendar files', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends the names of the teams with the link', async () => {
    const share = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { share });
    await shareOrCopyLink('Heim – Gast', 'https://example.org/#/match/1');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ text: 'Heim – Gast' }));
  });

  it('copies nothing after a second tap on "Teilen"', async () => {
    const writeText = vi.fn();
    const share = async () => {
      throw new DOMException('An earlier share has not yet completed.', 'InvalidStateError');
    };
    vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    expect(await shareOrCopyLink('Heim – Gast', 'https://example.org/')).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('says "copied" only when the text is copied', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue(null);
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => undefined } });
    expect(await copyText('Halle 1', 'Adresse kopieren:')).toBe(true);
    vi.stubGlobal('navigator', {});
    expect(await copyText('Halle 1', 'Adresse kopieren:')).toBe(false);
    expect(prompt).toHaveBeenCalledWith('Adresse kopieren:', 'Halle 1');
  });

  // Some mail and chat apps change "#" and "?" in a link
  it.each([
    ['/bvm-liga/match/x', '?season=2026-27', '/bvm-liga/#/match/x?season=2026-27'],
    ['/bvm-liga/%23/match/x', '?season=2026-27', '/bvm-liga/#/match/x?season=2026-27'],
    ['/bvm-liga/%23/match/x%3Fseason=2026-27', '', '/bvm-liga/#/match/x?season=2026-27'],
    ['/bvm-liga/index.html%23/live', '', '/bvm-liga/#/live'],
    ['/bvm-liga/%23/', '', '/bvm-liga/#/'],
  ])('404.html opens the app for %s%s', (pathname, search, target) => {
    const page = fs.readFileSync(path.resolve(process.cwd(), 'public/404.html'), 'utf8');
    const replace = vi.fn();
    const location = { hostname: 'club.github.io', hash: '', pathname, search, replace };
    new Function('window', /<script>([\s\S]*?)<\/script>/.exec(page)![1]!)({ location });
    expect(replace).toHaveBeenCalledExactlyOnceWith(target);
  });

  it('a calendar file that is made later replaces the older one', () => {
    const sequence = (now: string) => {
      const file = buildSingleTieIcs({ tie: PLAYED, seasonId: '2026-27' }, new Date(now));
      return Number(/^SEQUENCE:(\d+)\r$/m.exec(file)?.[1]);
    };
    expect(sequence('2026-12-29T10:05:00Z') - sequence('2026-12-29T10:00:00Z')).toBe(5);
  });
});
