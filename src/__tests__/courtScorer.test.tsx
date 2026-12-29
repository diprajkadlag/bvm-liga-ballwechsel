import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CourtScorerDrawer } from '../components/captain/CourtScorerDrawer';
import type { DisciplineMatch } from '../types/domain';
import { disciplinesWith, sets } from './helpers/leagueFixtures';

function firstDouble(changes: Partial<DisciplineMatch> = {}): DisciplineMatch {
  return disciplinesWith({ '1HD': changes })[0]!;
}

const THREE_SETS = firstDouble({
  homePlayers: ['Lukas Weber', 'Ralf H.'],
  awayPlayers: ['Stefan Becker', 'Thomas Braun'],
  sets: sets('21:15', '18:21', '21:18'),
  outcome: 'completed',
});

/** Like the match page: it keeps each saved state and shows it again. */
async function openScorer(discipline: DisciplineMatch) {
  const user = userEvent.setup();
  const saved: DisciplineMatch[] = [];

  function MatchPage() {
    const [current, setCurrent] = useState(discipline);
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Live-Eingabe
        </button>
        {open && (
          <CourtScorerDrawer
            discipline={current}
            homeTeamName="1. BV Mülheim 7"
            awayTeamName="Tbd. Osterfeld 2"
            isHomeBvm
            onSave={async (next) => {
              saved.push(next);
              setCurrent(next);
            }}
            onClose={() => setOpen(false)}
          />
        )}
      </>
    );
  }

  render(<MatchPage />);
  await user.click(screen.getByRole('button', { name: 'Live-Eingabe' }));
  const dialog = screen.getByRole('dialog');
  await waitFor(() =>
    expect(dialog.contains(document.activeElement)).toBe(true),
  );
  return { user, lastSaved: () => saved.at(-1), saved };
}

describe('Scorer: a correction in set 1 or 2', () => {
  it('keeps set 3 when the captain types set 1 again', async () => {
    const { user, lastSaved } = await openScorer(THREE_SETS);
    await user.click(screen.getByRole('tab', { name: 'Sätze & Wertung' }));
    await user.clear(screen.getByLabelText('Satz 1 Heim'));
    expect(screen.getByLabelText('Satz 3 Heim')).toHaveValue(21);
    await user.type(screen.getByLabelText('Satz 1 Heim'), '22');
    await user.clear(screen.getByLabelText('Satz 1 Gast'));
    await user.type(screen.getByLabelText('Satz 1 Gast'), '20');

    expect(lastSaved()).toMatchObject({
      sets: sets('22:20', '18:21', '21:18'),
      outcome: 'completed',
    });
  });

  it('keeps set 3 when the live counter takes one point back', async () => {
    const { user, lastSaved } = await openScorer(
      firstDouble({ sets: sets('21:15', '18:21', '5:3'), outcome: 'live' }),
    );
    await user.click(screen.getByRole('button', { name: /Satz 2/ }));
    await user.click(screen.getByRole('button', { name: 'Gast -1' }));
    await user.click(screen.getByRole('button', { name: /^Gast .*, \+1$/ }));
    expect(lastSaved()).toMatchObject({
      sets: sets('21:15', '18:21', '5:3'),
      outcome: 'live',
    });
  });

  it('deletes set 3 when one side wins set 1 and set 2', async () => {
    const { user, lastSaved } = await openScorer(THREE_SETS);
    await user.click(screen.getByRole('tab', { name: 'Sätze & Wertung' }));
    for (const [label, points] of [
      ['Satz 2 Heim', '21'],
      ['Satz 2 Gast', '19'],
    ] as const) {
      await user.clear(screen.getByLabelText(label));
      await user.type(screen.getByLabelText(label), points);
    }
    expect(lastSaved()).toMatchObject({
      sets: sets('21:15', '21:19'),
      outcome: 'completed',
    });
    expect(screen.getByLabelText('Satz 3 Heim')).toBeDisabled();
  });

  it('never saves a set that is only half typed', async () => {
    const { user, saved } = await openScorer(THREE_SETS);
    await user.click(screen.getByRole('tab', { name: 'Sätze & Wertung' }));
    await user.clear(screen.getByLabelText('Satz 1 Heim'));
    await user.type(screen.getByLabelText('Satz 1 Heim'), '2');
    expect(saved).toEqual([]);
    expect(screen.getByText('Noch nicht gespeichert')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Satz 1 Heim'), '1');
    expect(saved.at(-1)?.sets).toEqual(THREE_SETS.sets);
    expect(await screen.findByText('Gespeichert')).toBeInTheDocument();
  });
});

describe('Scorer: names', () => {
  it('takes a full name from real key presses', async () => {
    const { user, lastSaved } = await openScorer(firstDouble());
    await user.click(screen.getByRole('tab', { name: 'Spieler' }));
    await user.click(screen.getByLabelText('Heim Spieler 1'));
    await user.keyboard('Lukas Weber');
    await user.click(screen.getByLabelText('Gast Spieler 2'));
    await user.keyboard('Jörg Groß-Lüder');
    expect(lastSaved()).toMatchObject({
      homePlayers: ['Lukas Weber', ''],
      awayPlayers: ['', 'Jörg Groß-Lüder'],
    });
  });
});
