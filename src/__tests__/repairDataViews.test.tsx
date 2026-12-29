import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeagueTable } from '../components/season/LeagueTable';
import { LeagueDataProvider, useLeagueData } from '../context/LeagueDataContext';
import { EMPTY_REPORT_DETAILS } from '../domain/matchReport';
import { TeamStandingsArraySchema } from '../domain/schemas';
import {
  LocalStorageAdapter,
  TIE_OVERRIDES_STORAGE_KEY,
  readLocalOverrides,
} from '../services/data/localAdapter';
import { loadReport, saveReport } from '../services/report/reportStorage';
import type { DisciplineCode, Tie } from '../types/domain';
import {
  DEMO_SEASONS,
  disciplinesWith,
  makeTie,
  readPublicData,
  sets,
  stubLeagueFetch,
} from './helpers/leagueFixtures';

// The adapter that the app uses in this test
let adapter: LocalStorageAdapter;
vi.mock('../services/data/dataAdapter', () => ({
  createDataAdapter: () => adapter,
}));

const WIN = { sets: sets('21:15', '21:18'), outcome: 'completed' } as const;
const OPEN_TIE = makeTie();
const FINISHED_TIE = makeTie({
  id: '2026-27-bvm-7-m101',
  status: 'completed',
  disciplines: disciplinesWith({ '1HD': WIN, DD: WIN }),
  updatedAt: '2026-10-10T20:00:00.000Z',
});

async function startApp() {
  const { result } = renderHook(() => useLeagueData(), {
    wrapper: LeagueDataProvider,
  });
  await waitFor(() => expect(result.current.loading).toBe(false));
  const shown = (id = OPEN_TIE.id) =>
    result.current.ties.find((t) => t.id === id)!;
  return {
    app: result,
    shown,
    discipline: (code: DisciplineCode, id = OPEN_TIE.id) =>
      shown(id).disciplines.find((d) => d.code === code)!,
  };
}

beforeEach(() => {
  adapter = new LocalStorageAdapter();
  stubLeagueFetch({ ties: [OPEN_TIE, FINISHED_TIE] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Entries of a captain on the page', () => {
  it('stay when a button saves an old state of the match', async () => {
    const { app, shown, discipline } = await startApp();
    // "Beendet" waits for the network and keeps the match of this moment
    const waiting = shown();
    await act(async () => {
      await app.current.saveDiscipline(waiting, '1HD', {
        ...discipline('1HD'),
        ...WIN,
      });
      await app.current.saveTie({ ...waiting, status: 'completed' });
    });
    expect(shown().status).toBe('completed');
    expect(discipline('1HD')).toMatchObject(WIN);
    expect(readLocalOverrides()[OPEN_TIE.id]?.disciplines[0]).toMatchObject(WIN);
  });

  it('follow the last of two quick taps', async () => {
    const { app, shown } = await startApp();
    const tap = (status: Tie['status']) =>
      act(() => {
        void app.current.saveTie({ ...shown(), status });
      });
    tap('live');
    tap('scheduled');
    expect(shown().status).toBe('scheduled');
    await act(async () => {});
    expect(shown().status).toBe('scheduled');
    expect(readLocalOverrides()[OPEN_TIE.id]?.status).toBe('scheduled');
  });

  it('of a second tab appear at once', async () => {
    const { app, shown, discipline } = await startApp();
    const otherTab = new LocalStorageAdapter();
    await otherTab.saveDiscipline(shown(), '1HD', {
      ...discipline('1HD'),
      ...WIN,
    });
    expect(discipline('1HD').sets).toEqual([]);
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: TIE_OVERRIDES_STORAGE_KEY }),
      );
    });
    expect(discipline('1HD')).toMatchObject(WIN);
    expect(app.current.syncStatus).toBe('saved_local');
  });

  it('are not part of the official matches that the database connection gets', async () => {
    await adapter.saveTie({ ...OPEN_TIE, status: 'live' });
    const subscribe = vi.spyOn(adapter, 'subscribeTies');
    const { shown } = await startApp();
    expect(shown().status).toBe('live');
    expect(subscribe.mock.lastCall?.[0]).toEqual([OPEN_TIE, FINISHED_TIE]);
  });
});

describe('"Begegnung zurücksetzen"', () => {
  const REPORT = {
    details: { ...EMPTY_REPORT_DETAILS, incidents: 'Halle zu kalt' },
    signed: null,
    protestSignatures: {},
  };

  it('shows the official result again and deletes the match report', async () => {
    const { app, shown, discipline } = await startApp();
    const { id } = FINISHED_TIE;
    saveReport(id, REPORT);
    saveReport(OPEN_TIE.id, REPORT);
    await act(async () => {
      await app.current.saveDiscipline(shown(id), '1HD', {
        ...discipline('1HD', id),
        sets: sets('15:21', '18:21'),
      });
    });
    expect(discipline('1HD', id).sets).toEqual(sets('15:21', '18:21'));

    let status;
    await act(async () => {
      status = await app.current.resetTie(id);
    });
    expect(status).toBe('saved_local');
    expect(shown(id)).toEqual(FINISHED_TIE);
    expect(readLocalOverrides()).toEqual({});
    expect(loadReport(id).details).toEqual(EMPTY_REPORT_DETAILS);
    expect(loadReport(OPEN_TIE.id)).toEqual(REPORT);
  });

  it('keeps entry and report when the reset did not work', async () => {
    const { app, shown } = await startApp();
    saveReport(OPEN_TIE.id, REPORT);
    await act(async () => {
      await app.current.saveTie({ ...shown(), status: 'live' });
    });
    vi.spyOn(adapter, 'resetTie').mockResolvedValue('sync_error');
    await act(async () => {
      await app.current.resetTie(OPEN_TIE.id);
    });
    expect(shown().status).toBe('live');
    expect(app.current.syncStatus).toBe('sync_error');
    expect(loadReport(OPEN_TIE.id)).toEqual(REPORT);
  });

  it('is not possible in an archived season', async () => {
    const { app } = await startApp();
    vi.spyOn(adapter, 'loadDataset').mockResolvedValue({
      ...(await adapter.loadDataset()),
      season: { ...DEMO_SEASONS[0]!, status: 'archived' },
      seasons: [{ ...DEMO_SEASONS[0]!, status: 'archived' }],
    });
    await act(async () => app.current.reload());
    await expect(app.current.resetTie(OPEN_TIE.id)).rejects.toThrow(
      'schreibgeschützt',
    );
  });
});

describe('Table of a division', () => {
  it.each(['2026-27', '2025-26'])(
    'has the order and the places of turnier.de (%s)',
    (season) => {
      const tables = TeamStandingsArraySchema.parse(
        readPublicData(`${season}/standings.json`),
      ).filter((t) => t.rows.length > 0);
      expect(tables.length).toBeGreaterThan(10);
      for (const standings of tables) {
        const { unmount } = render(
          <LeagueTable standings={standings} team={undefined} />,
        );
        for (const table of screen.getAllByRole('table')) {
          const shown = within(table)
            .getAllByRole('row')
            .filter((row) => within(row).queryByRole('rowheader') !== null);
          expect(shown).toHaveLength(standings.rows.length);
          standings.rows.forEach((official, i) => {
            const [rank] = within(shown[i]!).getAllByRole('cell');
            const name = within(shown[i]!).getByRole('rowheader');
            expect(Number.parseInt(rank!.textContent!, 10)).toBe(official.rank);
            expect(name).toHaveTextContent(official.teamName);
          });
        }
        unmount();
      }
    },
  );
});
