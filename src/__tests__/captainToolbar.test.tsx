import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CaptainToolbar } from '../components/captain/CaptainToolbar';
import { computeTeamRecord, summarizeTie } from '../domain/aggregation';
import type { Tie } from '../types/domain';
import {
  disciplinesWith,
  emptyDisciplines,
  makeTie,
  sets,
} from './helpers/leagueFixtures';

vi.mock('../context/LeagueDataContext', () => ({
  useLeagueData: () => ({ adapterMode: 'local' }),
}));

const WON = { sets: sets('21:15', '21:18'), outcome: 'completed' as const };

function openToolbar(tie: Tie) {
  const user = userEvent.setup();
  const onUpdateTie = vi.fn(async (next: Tie) => void next);
  const onResetMatch = vi.fn(async () => true);
  render(
    <CaptainToolbar
      tie={tie}
      onUpdateTie={onUpdateTie}
      onResetMatch={onResetMatch}
      onExportJson={() => '[]'}
      onImportJson={async () => ({ ok: true, importedCount: 0, skippedCount: 0 })}
      onResetLocal={async () => undefined}
    />,
  );
  const openOptions = () =>
    user.click(screen.getByRole('button', { name: /Weitere Optionen/ }));
  return {
    user,
    onUpdateTie,
    onResetMatch,
    openOptions,
    chooseWalkover: async (label: RegExp) => {
      await openOptions();
      await user.selectOptions(
        screen.getByLabelText('Gesamtspiel Sonderwertung'),
        screen.getByRole('option', { name: label }),
      );
      return onUpdateTie.mock.calls[0]![0];
    },
    chooseStatus: (label: string) =>
      user.click(
        within(
          screen.getByRole('group', { name: 'Begegnungsstatus' }),
        ).getByRole('button', { name: label }),
      ),
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('Captain toolbar: take back "Kampflos"', () => {
  it('plans the match again when it has no result, so it is no 0:0 draw', async () => {
    const next = await openToolbar(
      makeTie({ status: 'completed', tieWalkover: 'home_walkover_win' }),
    ).chooseWalkover(/Regulär/);
    expect(next).toMatchObject({ status: 'scheduled', tieWalkover: null });
    expect(computeTeamRecord('bvm-7', [next])).toMatchObject({
      played: 0,
      draws: 0,
    });
  });

  it('keeps the match finished when all its results are there', async () => {
    const next = await openToolbar(
      makeTie({
        status: 'completed',
        tieWalkover: 'away_walkover_win',
        disciplines: emptyDisciplines().map((d) => ({ ...d, ...WON })),
      }),
    ).chooseWalkover(/Regulär/);
    expect(next).toMatchObject({ status: 'completed', tieWalkover: null });
    expect(summarizeTie(next)).toMatchObject({ homeMatches: 8, awayMatches: 0 });
  });

  it('keeps the match finished when turnier.de gave a total', async () => {
    const next = await openToolbar(
      makeTie({
        status: 'completed',
        tieWalkover: 'home_walkover_win',
        officialHeadlineScore: { home: 5, away: 3 },
      }),
    ).chooseWalkover(/Regulär/);
    expect(next.status).toBe('completed');
    expect(summarizeTie(next)).toMatchObject({ homeMatches: 5, awayMatches: 3 });
  });
});

describe('Captain toolbar: set "Kampflos"', () => {
  it('finishes the match with the full total', async () => {
    const next = await openToolbar(makeTie()).chooseWalkover(/für Gast \(0:8\)/);
    expect(next.status).toBe('completed');
    expect(summarizeTie(next)).toMatchObject({
      homeMatches: 0,
      awayMatches: 8,
      bvmOutcome: 'loss',
    });
  });

  it('offers 6:0 for a youth match with 6 disciplines', async () => {
    const next = await openToolbar(
      makeTie({ disciplines: emptyDisciplines('nrw-6-21') }),
    ).chooseWalkover(/für Heim \(6:0\)/);
    expect(summarizeTie(next)).toMatchObject({ homeMatches: 6, awayMatches: 0 });
  });
});

describe('Captain toolbar: status', () => {
  it('asks before it finishes a match with open disciplines', async () => {
    const toolbar = openToolbar(
      makeTie({
        status: 'live',
        disciplines: disciplinesWith({ '1HD': WON, DD: WON }),
      }),
    );
    await toolbar.chooseStatus('Beendet');
    expect(screen.getByText(/Erst 2 von 8 Disziplinen/)).toBeInTheDocument();
    await toolbar.user.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(toolbar.onUpdateTie).not.toHaveBeenCalled();

    await toolbar.chooseStatus('Beendet');
    await toolbar.user.click(
      screen.getByRole('button', { name: 'Ja, beenden' }),
    );
    expect(toolbar.onUpdateTie.mock.calls.map(([tie]) => tie.status)).toEqual([
      'completed',
    ]);
  });

  it('clears a match only after a yes', async () => {
    const answer = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const toolbar = openToolbar(makeTie());
    await toolbar.openOptions();
    const button = screen.getByRole('button', { name: /Begegnung zurücksetzen/ });
    await toolbar.user.click(button);
    expect(toolbar.onResetMatch).not.toHaveBeenCalled();
    answer.mockReturnValue(true);
    await toolbar.user.click(button);
    expect(toolbar.onResetMatch).toHaveBeenCalledOnce();
  });
});
