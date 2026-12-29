import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchReportModal } from '../components/report/MatchReportModal';
import { loadReport, saveReport } from '../services/report/reportStorage';
import type { Tie } from '../types/domain';
import {
  HOME_HALL,
  disciplinesWith,
  makeTeam,
  makeTie,
  sets,
} from './helpers/leagueFixtures';

const PAD = { width: 600, height: 300 };

const DECIDED = {
  homePlayers: ['Max Muster'],
  awayPlayers: ['Ole Test'],
  sets: sets('21:8', '21:19'),
  outcome: 'completed' as const,
};
const TIE = makeTie({
  status: 'completed',
  scheduledAt: '2026-12-19T18:00:00+01:00',
  disciplines: disciplinesWith({
    '1HD': DECIDED, '2HD': DECIDED, DD: DECIDED, '1HE': DECIDED,
    '2HE': DECIDED, '3HE': DECIDED, GD: DECIDED,
    DE: { ...DECIDED, sets: sets('21:11', '9:4'), outcome: 'away_retired' },
  }),
});
const APP_TEXT =
  '* DE: Aufgabe durch Ole Test (Gast) beim Stand von 9:4 im 2. Satz';

function show(tie: Tie = TIE, onClose = vi.fn()) {
  const ui = (current: Tie) => (
    <MatchReportModal
      tie={current}
      team={makeTeam()}
      venue={HOME_HALL}
      rostersByTeamId={new Map()}
      onClose={onClose}
    />
  );
  const { rerender } = render(ui(tie));
  return { onClose, change: (next: Tie) => rerender(ui(next)) };
}

const incidents = () => screen.getByLabelText('Besondere Vorkommnisse');
const reportScore = () =>
  screen
    .getByRole('dialog', { name: 'Spielbericht' })
    .querySelector<HTMLElement>('.bw-report-score')!;

function drawLine(points: Array<[x: number, y: number]>) {
  const pad = screen.getByTestId('signature-pad');
  const [first, ...rest] = points.map(([clientX, clientY]) => ({
    clientX, clientY, pointerId: 1, button: 0,
  }));
  fireEvent.pointerDown(pad, first);
  for (const point of rest) fireEvent.pointerMove(pad, point);
  fireEvent.pointerUp(pad, rest.at(-1) ?? first);
}

async function sign(side: 'Heim' | 'Gast') {
  await userEvent.click(
    screen.getByRole('button', { name: `${side} unterschreiben` }),
  );
  drawLine([[60, 150], [200, 60], [340, 240], [480, 120]]);
  await userEvent.click(screen.getByRole('button', { name: 'Fertig' }));
}

const signatures = () => screen.queryAllByRole('img', { name: /^Unterschrift/ });

/** jsdom knows neither pointer events nor the size of an element. */
class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

beforeEach(() => {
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
  // The app asks before it deletes a signature: here the answer is "yes"
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, PAD.width, PAD.height),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Report dialog', () => {
  it('shows the result and writes the retirement itself', () => {
    show();
    const dialog = screen.getByRole('dialog', { name: 'Spielbericht' });
    expect(reportScore()).toHaveTextContent('8:0');
    expect(reportScore()).toBeVisible();
    expect(
      within(dialog).getByText('Sieger: 1. BV Mülheim 7'),
    ).toBeVisible();
    expect(incidents()).toHaveValue(APP_TEXT);
    expect(screen.queryByText(/noch kein Ergebnis/)).not.toBeInTheDocument();
  });

  it('keeps the remarks of the captain on this device', async () => {
    const user = userEvent.setup();
    show();
    await user.clear(incidents());
    await user.type(incidents(), 'Licht defekt');
    await user.type(screen.getByLabelText(/Ersatzspieler/), 'Mia Ersatz');
    expect(loadReport(TIE.id).details).toMatchObject({
      incidents: 'Licht defekt',
      substitutes: 'Mia Ersatz',
    });

    await user.click(screen.getByRole('button', { name: 'Text der App nehmen' }));
    expect(incidents()).toHaveValue(APP_TEXT);
  });

  it('warns while results are missing', () => {
    show({
      ...TIE,
      status: 'live',
      disciplines: disciplinesWith({ '1HD': DECIDED }),
    });
    expect(
      screen.getByText(/7 Spiele haben noch kein Ergebnis/),
    ).toBeVisible();
    expect(screen.getByText('Noch kein Endergebnis')).toBeVisible();
  });
});

describe('Signatures of both captains', () => {
  it('are drawn, stored and fix the content of the report', async () => {
    show();
    await sign('Heim');
    await waitFor(() => expect(signatures()).toHaveLength(1));
    await userEvent.click(
      screen.getByRole('button', { name: 'Angaben & Bemerkungen anzeigen' }),
    );
    expect(incidents()).toBeDisabled();

    await sign('Gast');
    await waitFor(() => expect(signatures()).toHaveLength(2));
    const { signed } = loadReport(TIE.id);
    expect(Object.keys(signed!.signatures)).toEqual(['home', 'away']);
    expect(signed!.content.totals.matches).toEqual([8, 0]);
    // 300 pixels are 1, on each size of the pad
    expect(signed!.signatures.home!.strokes).toEqual([
      [0.2, 0.5, 0.6667, 0.2, 1.1333, 0.8, 1.6, 0.4],
    ]);
  });

  it('a tap is no signature, and "Löschen" cleans the pad', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('button', { name: 'Heim unterschreiben' }));
    const done = screen.getByRole('button', { name: 'Fertig' });
    drawLine([[100, 100]]);
    expect(done).toBeDisabled();
    drawLine([[60, 150], [480, 120]]);
    expect(done).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(done).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByTestId('signature-pad')).not.toBeInTheDocument();
    expect(signatures()).toHaveLength(0);
  });

  it('can be removed one by one; then the remarks are open again', async () => {
    const user = userEvent.setup();
    show();
    await sign('Heim');
    await sign('Gast');
    await user.click(await screen.findByRole('button', { name: 'Unterschrift Heim löschen' }));
    expect(signatures()).toHaveLength(1);
    await user.click(
      screen.getByRole('button', { name: 'Angaben & Bemerkungen anzeigen' }),
    );
    expect(incidents()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Unterschrift Gast löschen' }));
    expect(incidents()).toBeEnabled();
    expect(loadReport(TIE.id).signed).toBeNull();
  });

  it('never move to a different result', async () => {
    const user = userEvent.setup();
    const { change } = show();
    await sign('Heim');
    await waitFor(() => expect(signatures()).toHaveLength(1));

    change({
      ...TIE,
      disciplines: TIE.disciplines.map((d) =>
        d.code === 'GD' ? { ...d, sets: sets('8:21', '19:21') } : d,
      ),
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nach der Unterschrift geändert',
    );
    // The signed version stays on the screen until the captain decides
    expect(reportScore()).toHaveTextContent('8:0');
    expect(reportScore()).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Gast unterschreiben' }),
    ).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /Neue Daten übernehmen/ }));
    expect(reportScore()).toHaveTextContent('7:1');
    expect(reportScore()).toBeVisible();
    expect(signatures()).toHaveLength(0);
  });

  it('Escape closes only the signature screen', async () => {
    const user = userEvent.setup();
    const { onClose } = show();
    await user.click(screen.getByRole('button', { name: 'Heim unterschreiben' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('signature-pad')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('PDF from the dialog', () => {
  it('is saved with the date and both teams in its name', async () => {
    const files: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: (file: Blob) => {
        files.push(file);
        return 'blob:report';
      },
      revokeObjectURL: () => {},
    }));
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });

    show();
    await userEvent.click(screen.getByRole('button', { name: 'PDF herunterladen' }));
    const name = 'Spielbericht_2026-12-19_1-BV-Mülheim-7_Tbd-Osterfeld-2.pdf';
    expect(await screen.findByText(`Download gestartet: ${name}`)).toBeVisible();
    expect(names).toEqual([name]);
    expect(files[0]).toMatchObject({ type: 'application/pdf', name });
  });

  it('goes to other apps when the phone can share files', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator), { canShare: () => true, share }),
    );
    show();
    await userEvent.click(screen.getByRole('button', { name: 'PDF teilen' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0]![0].files[0].type).toBe('application/pdf');
  });
});

describe('Stored reports', () => {
  it('a broken entry does not break the app', () => {
    localStorage.setItem('bvm_ballw_report_x', '{broken');
    expect(loadReport('x').signed).toBeNull();
    localStorage.setItem('bvm_ballw_report_x', '{"signed":{"content":{}}}');
    expect(loadReport('x').signed).toBeNull();
  });

  it('reports when the browser stores nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(saveReport('x', loadReport('x'))).toBe(false);
  });
});
