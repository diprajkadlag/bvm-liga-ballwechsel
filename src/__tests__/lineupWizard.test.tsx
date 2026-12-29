import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LineupWizardModal } from '../components/captain/LineupWizardModal';
import type {
  DisciplineCode,
  DisciplineMatch,
  ScoringFormat,
} from '../types/domain';
import {
  disciplinesWith,
  emptyDisciplines,
  makeTeam,
  sets,
} from './helpers/leagueFixtures';

const OLD_STAMP = '2026-12-20T12:00:00.000Z';
const OWN_NAME = 'Anderen BVM-Spielernamen eingeben';

function openWizard(
  disciplines: DisciplineMatch[],
  {
    isHomeBvm = true,
    scoringFormat = 'nrw-8-21',
  }: { isHomeBvm?: boolean; scoringFormat?: ScoringFormat } = {},
) {
  const user = userEvent.setup();
  const onClose = vi.fn();
  const onSaveAll = vi.fn(async (next: DisciplineMatch[]) => void next);
  const wizard = (current: DisciplineMatch[]) => (
    <LineupWizardModal
      disciplines={current}
      homeTeamName={isHomeBvm ? '1. BV Mülheim 7' : 'Tbd. Osterfeld 2'}
      awayTeamName={isHomeBvm ? 'Tbd. Osterfeld 2' : '1. BV Mülheim 7'}
      opponentName="Tbd. Osterfeld 2"
      isHomeBvm={isHomeBvm}
      bvmTeam={makeTeam({ scoringFormat })}
      allTeams={[]}
      rostersByTeamId={new Map()}
      opponentSlotsFromGuest={new Set()}
      onSaveAll={onSaveAll}
      onClose={() => onClose()}
    />
  );
  const { rerender } = render(wizard(disciplines));

  return {
    user,
    onClose,
    onSaveAll,
    /** Another phone changed the match while the wizard is open. */
    changeOnOtherPhone: (next: DisciplineMatch[]) => rerender(wizard(next)),
    addOwnPlayer: async (name: string) => {
      await user.click(screen.getByLabelText(OWN_NAME));
      await user.keyboard(`${name}{Enter}`);
    },
    save: async () => {
      await user.click(
        screen.getByRole('button', { name: 'Aufstellung speichern' }),
      );
      await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
      const saved = onSaveAll.mock.calls[0]![0];
      return (code: DisciplineCode) => saved.find((d) => d.code === code)!;
    },
  };
}

describe('Lineup wizard: save while another phone counts points', () => {
  it('writes the new names and keeps the newer points', async () => {
    const wizard = openWizard(disciplinesWith({}));
    await wizard.addOwnPlayer('Lukas Weber');

    const newer = disciplinesWith({
      '1HD': { sets: sets('21:15', '11:7'), outcome: 'live', court: 3 },
      DD: {
        homePlayers: ['Anna Schulz', 'Eva Klein'],
        sets: sets('21:9', '21:12'),
        outcome: 'completed',
        note: 'Ersatz',
        updatedAt: OLD_STAMP,
      },
    });
    wizard.changeOnOtherPhone(newer);

    const saved = await wizard.save();
    expect(saved('1HD')).toMatchObject({
      homePlayers: ['Lukas Weber', ''],
      sets: sets('21:15', '11:7'),
      outcome: 'live',
      court: 3,
    });
    // Nobody changed these names here, so the entry stays exactly as it is
    expect(saved('DD')).toEqual(newer.find((d) => d.code === 'DD'));
  });

  it('keeps the names that another phone entered on the other side', async () => {
    const wizard = openWizard(disciplinesWith({}));
    await wizard.addOwnPlayer('Lukas Weber');
    wizard.changeOnOtherPhone(
      disciplinesWith({
        '1HD': { awayPlayers: ['Stefan Becker', 'Thomas Braun'] },
        '1HE': { homePlayers: ['Ralf H.'] },
      }),
    );

    const saved = await wizard.save();
    expect(saved('1HD')).toMatchObject({
      homePlayers: ['Lukas Weber', ''],
      awayPlayers: ['Stefan Becker', 'Thomas Braun'],
    });
    expect(saved('1HE').homePlayers).toEqual(['Ralf H.']);
  });

  it('gives a new time stamp only to the disciplines that changed', async () => {
    const wizard = openWizard(
      disciplinesWith({
        '1HD': { updatedAt: OLD_STAMP },
        DD: { updatedAt: OLD_STAMP },
      }),
    );
    await wizard.addOwnPlayer('Lukas Weber');
    const saved = await wizard.save();
    expect(saved('1HD').updatedAt).not.toBe(OLD_STAMP);
    expect(saved('DD').updatedAt).toBe(OLD_STAMP);
  });

  it('changes nothing when the captain only looks and saves', async () => {
    const wizard = openWizard(disciplinesWith({}));
    const newer = disciplinesWith({
      '1HD': {
        homePlayers: ['Lukas Weber', 'Ralf H.'],
        sets: sets('21:15'),
        outcome: 'live',
        updatedAt: OLD_STAMP,
      },
    });
    wizard.changeOnOtherPhone(newer);
    await wizard.save();
    expect(wizard.onSaveAll).toHaveBeenCalledExactlyOnceWith(newer);
  });
});

describe('Lineup wizard: names', () => {
  it('removes a name', async () => {
    const wizard = openWizard(
      disciplinesWith({ '1HD': { homePlayers: ['Lukas Weber', 'Ralf H.'] } }),
    );
    await wizard.user.click(
      screen.getByRole('button', { name: 'Spieler 1 entfernen' }),
    );
    const saved = await wizard.save();
    expect(saved('1HD').homePlayers).toEqual(['', 'Ralf H.']);
  });

  it('writes the own names on the right side of an away match', async () => {
    const wizard = openWizard(disciplinesWith({}), { isHomeBvm: false });
    await wizard.addOwnPlayer('Lukas Weber');
    await wizard.user.click(screen.getByLabelText('Gegner Spieler 1'));
    await wizard.user.keyboard('Stefan Becker');
    const saved = await wizard.save();
    expect(saved('1HD')).toMatchObject({
      homePlayers: ['Stefan Becker', ''],
      awayPlayers: ['Lukas Weber', ''],
    });
  });

  it('has 6 steps for a youth match with 6 disciplines', async () => {
    const mini = emptyDisciplines('nrw-6-21');
    const wizard = openWizard(mini, { scoringFormat: 'nrw-6-21' });
    expect(screen.getByText('0 von 6 besetzt')).toBeInTheDocument();
    await wizard.addOwnPlayer('Mia Klein');
    await wizard.save();
    const saved = wizard.onSaveAll.mock.calls[0]![0];
    expect(saved.map((d) => d.code)).toEqual(mini.map((d) => d.code));
    expect(saved[0]!.homePlayers[0]).toBe('Mia Klein');
  });

  it('closes once with Escape and saves nothing', async () => {
    const wizard = openWizard(disciplinesWith({}));
    await wizard.addOwnPlayer('Lukas Weber');
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
    await wizard.user.keyboard('{Escape}');
    expect(wizard.onClose).toHaveBeenCalledOnce();
    expect(wizard.onSaveAll).not.toHaveBeenCalled();
  });
});
