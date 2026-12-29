import { useRef, useState, type ReactNode } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HashRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { CourtScorerDrawer } from '../components/captain/CourtScorerDrawer';
import { LineupWizardModal } from '../components/captain/LineupWizardModal';
import { OpponentLineupShareModal } from '../components/captain/OpponentLineupShareModal';
import { LineupPlanner } from '../components/season/LineupPlanner';
import { useDialogA11y } from '../design/useDialogA11y';
import { EMPTY_REPORT_DETAILS, buildReportContent } from '../domain/matchReport';
import { DisciplineMatchSchema } from '../domain/schemas';
import {
  getSeasonStorageKey,
  readLocalOverrides,
} from '../services/data/localAdapter';
import { saveReport } from '../services/report/reportStorage';
import type {
  DisciplineMatch,
  RankedRosterEntry,
  Team,
  TeamRoster,
  Tie,
} from '../types/domain';
import {
  HOME_HALL,
  disciplinesWith,
  emptyDisciplines,
  makeTeam,
  makeTie,
  sets,
  stubLeagueFetch,
} from './helpers/leagueFixtures';

const WON = { sets: sets('21:15', '21:18'), outcome: 'completed' as const };
const TEAM = makeTeam({
  roster: [
    { id: 'p1', firstName: 'Lukas', lastName: 'Weber', gender: 'm', rank: 1 },
    { id: 'p2', firstName: 'Max', lastName: 'Richter', gender: 'm', rank: 2 },
  ],
});

/** The answer of the captain to each question of the app */
const confirm = vi.fn(() => true);

beforeEach(() => {
  confirm.mockReset().mockReturnValue(true);
  vi.spyOn(window, 'confirm').mockImplementation(confirm);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The back key of a phone. The browser and the app need a moment after it. */
async function pressBack() {
  await act(async () => {
    const isDone = new Promise((resolve) =>
      window.addEventListener('popstate', resolve, { once: true }),
    );
    window.history.back();
    await isDone;
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

const waitForHistory = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)));

/**
 * Opens the app on a match and unlocks it with the demo PIN. `entered` is what the
 * captain has already entered on this phone.
 */
async function openMatchAsCaptain(tie: Tie, entered?: Partial<Tie>) {
  stubLeagueFetch({ ties: [tie], teams: [TEAM] });
  if (entered) {
    localStorage.setItem(
      getSeasonStorageKey(),
      JSON.stringify({ [tie.id]: { ...tie, ...entered } }),
    );
  }
  window.location.hash = `#/match/${tie.id}`;
  render(<App />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /Live-Eingabe/ }));
  await user.type(await screen.findByLabelText('Team-PIN'), '2026');
  await user.click(screen.getByRole('button', { name: 'Entsperren' }));
  await screen.findByRole('region', { name: 'Kapitän-Steuerung' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  return { user, stored: () => readLocalOverrides()[tie.id] };
}

describe('Back key while a dialog is open', () => {
  function Dialog({ name, onClose }: { name: string; onClose: () => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useDialogA11y(true, ref, onClose);
    return (
      <div ref={ref} role="dialog" aria-label={name}>
        <button type="button" onClick={onClose}>
          {name} schließen
        </button>
      </div>
    );
  }

  function Page({ children }: { children: ReactNode }) {
    return (
      <>
        <h1>{useLocation().pathname}</h1>
        {children}
      </>
    );
  }

  /** `onAsk` answers whether the dialog may close. */
  function Pages({ names, onAsk }: { names: string[]; onAsk?: () => boolean }) {
    const [open, setOpen] = useState<string[]>([]);
    return (
      <HashRouter>
        <Page>
          <button type="button" onClick={() => setOpen(names)}>
            Öffnen
          </button>
          {open.map((name) => (
            <Dialog
              key={name}
              name={name}
              onClose={() => {
                if (onAsk && !onAsk()) return;
                setOpen((list) => list.filter((n) => n !== name));
              }}
            />
          ))}
        </Page>
      </HashRouter>
    );
  }

  async function open(names: string[], onAsk?: () => boolean) {
    window.location.hash = '#/plan';
    window.location.hash = '#/match';
    await waitForHistory();
    render(<Pages names={names} onAsk={onAsk} />);
    await userEvent.click(screen.getByRole('button', { name: 'Öffnen' }));
    await waitForHistory();
  }

  const page = () => screen.getByRole('heading', { level: 1 }).textContent;
  const dialogs = () =>
    screen.queryAllByRole('dialog').map((d) => d.getAttribute('aria-label'));

  it('closes the dialog and the page stays', async () => {
    await open(['Aufstellung']);
    await pressBack();
    expect(dialogs()).toEqual([]);
    expect(page()).toBe('/match');
    await pressBack();
    expect(page()).toBe('/plan');
  });

  it('needs no second tap after a dialog was closed with its button', async () => {
    await open(['Aufstellung']);
    await userEvent.click(
      screen.getByRole('button', { name: 'Aufstellung schließen' }),
    );
    await waitForHistory();
    await pressBack();
    expect(page()).toBe('/plan');
  });

  it('closes only the newest of two dialogs', async () => {
    await open(['Spielbericht', 'Unterschrift']);
    await pressBack();
    expect(dialogs()).toEqual(['Spielbericht']);
    await pressBack();
    expect(dialogs()).toEqual([]);
    expect(page()).toBe('/match');
  });

  it('still works after a dialog has asked first and stayed open', async () => {
    const mayClose = vi.fn(() => false);
    await open(['Aufstellung'], mayClose);
    await pressBack();
    await pressBack();
    expect(mayClose).toHaveBeenCalledTimes(2);
    expect(dialogs()).toEqual(['Aufstellung']);
    expect(page()).toBe('/match');
    mayClose.mockReturnValue(true);
    await pressBack();
    expect(dialogs()).toEqual([]);
    expect(page()).toBe('/match');
  });
});

describe('Scorer', () => {
  type ScorerProps = Partial<Parameters<typeof CourtScorerDrawer>[0]>;

  /** Like the app: after each save the discipline comes back with a new time. */
  function openScorer(changes: Partial<DisciplineMatch> = {}, props: ScorerProps = {}) {
    const saved: DisciplineMatch[] = [];
    const onClose = vi.fn();
    let showInApp: (next: DisciplineMatch) => void = () => undefined;

    function MatchPage() {
      const [current, setCurrent] = useState(
        disciplinesWith({ '1HD': changes })[0]!,
      );
      showInApp = setCurrent;
      return (
        <CourtScorerDrawer
          discipline={current}
          homeTeamName="1. BV Mülheim 7"
          awayTeamName="Tbd. Osterfeld 2"
          isHomeBvm
          onSave={async (next) => {
            saved.push(next);
            setCurrent({ ...next, updatedAt: new Date().toISOString() });
          }}
          onClose={onClose}
          {...props}
        />
      );
    }

    render(<MatchPage />);
    const user = userEvent.setup();
    const button = (name: string | RegExp) => screen.getByRole('button', { name });
    return {
      user,
      saved,
      onClose,
      button,
      openTab: (name: string) => user.click(screen.getByRole('tab', { name })),
      tap: (name: string | RegExp) => user.click(button(name)),
      showInApp: (next: DisciplineMatch) => act(() => showInApp(next)),
      choose: async (option: string) => {
        await user.click(screen.getByRole('tab', { name: 'Sätze & Wertung' }));
        await user.selectOptions(
          screen.getByLabelText('Sonderwertung / Status'),
          option,
        );
      },
      type: async (changes: Array<[field: string, points: string]>) => {
        await user.click(screen.getByRole('tab', { name: 'Sätze & Wertung' }));
        for (const [field, points] of changes) {
          await user.clear(screen.getByLabelText(field));
          if (points) await user.type(screen.getByLabelText(field), points);
        }
      },
    };
  }

  it('saves only a note that the storage accepts, and says so before the limit', async () => {
    const { openTab, saved } = openScorer(WON);
    await openTab('Sätze & Wertung');
    const enterNote = (length: number) =>
      act(async () => {
        fireEvent.change(screen.getByLabelText('Notiz (optional)'), {
          target: { value: 'x'.repeat(length) },
        });
      });
    await enterNote(260);
    expect(screen.getByText('Noch 40 Zeichen möglich.')).toBeVisible();
    // Some keyboards of phones do not know the limit of the field
    await enterNote(340);
    expect(screen.getByText(/^Höchstens 300 Zeichen/)).toBeVisible();
    expect(saved).toHaveLength(2);
    expect(DisciplineMatchSchema.parse(saved[1]).note).toHaveLength(300);
  });

  it('reports a change of another phone, but not an own tap', async () => {
    const { tap, saved, showInApp } = openScorer();
    const notice = () => screen.queryByText('Von anderem Gerät aktualisiert');
    await tap(/^Heim .*, \+1$/);
    await tap(/^Gast .*, \+1$/);
    expect(saved.at(-1)?.sets).toEqual(sets('1:1'));
    expect(notice()).toBeNull();
    showInApp({ ...saved.at(-1)!, sets: sets('2:1') });
    expect(notice()).toBeVisible();
  });

  it('does not undo a tap when the answer to an earlier tap arrives late', async () => {
    const answers: Array<() => void> = [];
    const { tap, button, saved, showInApp } = openScorer({}, {
      onSave: (next) => {
        saved.push(next);
        return new Promise<void>((resolve) => answers.push(resolve));
      },
    });
    await tap(/^Heim .*, \+1$/);
    await tap(/^Heim .*, \+1$/);
    showInApp(saved[0]!);
    await act(async () => answers[0]!());
    expect(button(/Satz 1/)).toHaveTextContent('2:0');
    showInApp(saved[1]!);
    await act(async () => answers[1]!());
    expect(button(/Satz 1/)).toHaveTextContent('2:0');
    expect(screen.queryByText('Von anderem Gerät aktualisiert')).toBeNull();
  });

  it.each([
    [
      'set 2 was 21:23, not 18:21',
      [['Satz 2 Heim', '21'], ['Satz 2 Gast', '23']],
      ['21:15', '21:23', '21:18'],
    ],
    [
      'set 1 and set 2 were the wrong way round',
      [
        ['Satz 1 Heim', '15'],
        ['Satz 1 Gast', '21'],
        ['Satz 2 Heim', '21'],
        ['Satz 2 Gast', '18'],
      ],
      ['15:21', '21:18', '21:18'],
    ],
  ] as Array<[string, Array<[string, string]>, string[]]>)(
    'keeps set 3 when %s',
    async (_case, changes, result) => {
      const { type, saved } = openScorer({
        sets: sets('21:15', '18:21', '21:18'),
        outcome: 'completed',
      });
      await type(changes);
      expect(saved.at(-1)?.sets).toEqual(sets(...result));
    },
  );

  it('asks before "Kampflos" deletes the sets', async () => {
    const { choose, saved } = openScorer({ ...WON, note: 'Netz gerissen' });
    confirm.mockReturnValue(false);
    await choose('away_walkover_win');
    expect(confirm).toHaveBeenLastCalledWith(
      'Damit werden eingetragene Daten gelöscht: Sätze. Fortfahren?',
    );
    await choose('pending');
    expect(confirm).toHaveBeenLastCalledWith(
      'Damit werden eingetragene Daten gelöscht: Sätze und Notiz. Fortfahren?',
    );
    expect(saved).toEqual([]);

    confirm.mockReturnValue(true);
    await choose('away_walkover_win');
    expect(saved).toEqual([
      expect.objectContaining({ sets: [], outcome: 'away_walkover_win' }),
    ]);
  });

  it('asks before it closes with a result that is not saved', async () => {
    const { user, type, tap, saved, onClose } = openScorer();
    await type([['Satz 1 Heim', '21'], ['Satz 1 Gast', '20'], ['Satz 2 Heim', '21']]);
    const savedBefore = saved.length;
    confirm.mockReturnValue(false);
    await tap('Fertig');
    await tap('Schließen');
    await user.keyboard('{Escape}');
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(onClose).not.toHaveBeenCalled();

    await type([['Satz 1 Gast', '19'], ['Satz 2 Heim', '']]);
    await tap('Fertig');
    expect(saved.length).toBeGreaterThan(savedBefore);
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('asks once before it changes a result of turnier.de', async () => {
    const { tap, saved } = openScorer(WON, { isOfficialResult: true });
    confirm.mockReturnValue(false);
    await tap('Gast -1');
    expect(confirm).toHaveBeenLastCalledWith(
      'Dieses Ergebnis kommt von turnier.de. Trotzdem hier ändern?',
    );
    expect(saved).toEqual([]);
    confirm.mockReturnValue(true);
    await tap('Gast -1');
    await tap('Gast -1');
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(saved.at(-1)?.sets).toEqual(sets('21:15', '21:16'));
  });

  it('does not say "Auto-Save aktiv" when nothing was saved', async () => {
    const { tap } = openScorer({}, { onSave: async () => 'Noch nicht gesendet' });
    await tap(/^Heim .*, \+1$/);
    expect(await screen.findByText('Noch nicht gesendet')).toBeVisible();
    expect(screen.queryByText(/Speichert automatisch|Gespeichert/)).toBeNull();
  });

  it('keeps the keyboard on "+1" at the end of a set and says the score', async () => {
    const { user, button } = openScorer({ sets: sets('20:5'), outcome: 'live' });
    const homePlus = () => button(/^Heim .*, \+1$/);
    homePlus().focus();
    await user.keyboard(' ');
    expect(homePlus()).toHaveFocus();
    expect(homePlus()).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByText('Satz 1: 21 zu 5. Satz 1 ist zu Ende.'),
    ).toHaveAttribute('role', 'status');
    await user.keyboard(' ');
    expect(button(/Satz 1/)).toHaveTextContent('21:5');
  });
});

describe('Lineup wizard', () => {
  type WizardProps = Partial<Parameters<typeof LineupWizardModal>[0]>;
  const TYPED = 'Anderen BVM-Spielernamen eingeben';

  function openWizard(disciplines = emptyDisciplines(), props: WizardProps = {}) {
    const onClose = vi.fn();
    const onSaveAll = vi.fn(async (_next: DisciplineMatch[]): Promise<boolean | void> => {});
    render(
      <LineupWizardModal
        disciplines={disciplines}
        homeTeamName="1. BV Mülheim 7"
        awayTeamName="Tbd. Osterfeld 2"
        opponentName="Tbd. Osterfeld 2"
        isHomeBvm
        bvmTeam={makeTeam()}
        allTeams={[]}
        rostersByTeamId={new Map()}
        opponentSlotsFromGuest={new Set()}
        onSaveAll={onSaveAll}
        onClose={onClose}
        {...props}
      />,
    );
    const user = userEvent.setup();
    return {
      user,
      onClose,
      onSaveAll,
      tap: (name: string | RegExp) =>
        user.click(screen.getByRole('button', { name })),
      typeName: (name: string) => user.type(screen.getByLabelText(TYPED), name),
      savedNames: () =>
        onSaveAll.mock.calls[0]![0].map((d) => d.homePlayers.join(' / ')),
    };
  }

  it.each(['Weiter', 'DD', 'Aufstellung speichern'])(
    'takes over a typed name when the captain taps "%s"',
    async (button) => {
      const { typeName, tap, savedNames } = openWizard();
      await typeName('Lukas Weber');
      await tap(button);
      if (button !== 'Aufstellung speichern') await tap('Aufstellung speichern');
      expect(savedNames()[0]).toBe('Lukas Weber / ');
    },
  );

  it('keeps a typed name on the screen when no place is free', async () => {
    const { typeName, tap, onSaveAll, savedNames } = openWizard(
      disciplinesWith({ '1HD': { homePlayers: ['Ralf H.', 'Max Richter'] } }),
    );
    await typeName('Lukas Weber');
    await tap('Weiter');
    await tap('Aufstellung speichern');
    expect(screen.getByRole('alert')).toHaveTextContent(
      '„Lukas Weber“ ist noch nicht eingetragen, weil kein Platz frei ist. „Übernehmen“ ersetzt Max Richter.',
    );
    expect(screen.getByRole('button', { name: '1. HD' })).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(
      screen.getByRole('heading', { name: '1. Herrendoppel' }),
    ).toBeVisible();
    expect(onSaveAll).not.toHaveBeenCalled();

    await tap('Übernehmen');
    expect(screen.queryByRole('alert')).toBeNull();
    await tap('Aufstellung speichern');
    expect(savedNames()[0]).toBe('Ralf H. / Lukas Weber');
  });

  it('does not remove a player whose name is typed again', async () => {
    const { typeName, tap, savedNames } = openWizard(
      disciplinesWith({ '1HD': { homePlayers: ['Ralf H.', ''] } }),
    );
    await typeName('Ralf H.{Enter}');
    await tap('Aufstellung speichern');
    expect(savedNames()[0]).toBe('Ralf H. / ');
  });

  it('asks before closing throws away the names', async () => {
    const { user, typeName, onClose } = openWizard();
    const closeBtn = screen.getByRole('button', {
      name: 'Aufstellungs-Assistent schließen',
    });
    await typeName('Lukas');
    confirm.mockReturnValue(false);
    await user.click(closeBtn);
    await user.keyboard('{Escape}');
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();

    // Without a change there is nothing to ask
    await user.clear(screen.getByLabelText(TYPED));
    await user.click(closeBtn);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stays open when nothing was saved', async () => {
    const { typeName, tap, onSaveAll, onClose } = openWizard();
    onSaveAll.mockResolvedValueOnce(false);
    await typeName('Lukas Weber');
    await tap('Aufstellung speichern');
    expect(onClose).not.toHaveBeenCalled();
    await tap('Aufstellung speichern');
    expect(onSaveAll).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('starts each step at its heading and marks it for a screen reader', async () => {
    const { tap } = openWizard();
    await tap('Weiter');
    expect(
      screen.getByRole('heading', { name: '2. Herrendoppel' }),
    ).toHaveFocus();
    expect(screen.getByRole('button', { name: '2. HD' })).toHaveAttribute(
      'aria-current',
      'step',
    );
  });

  it('shows no result of the rule check for an empty lineup and never "BLV-NRW ✓"', async () => {
    const { typeName, tap } = openWizard();
    expect(screen.queryByText(/BLV-NRW|Regelfehler/)).toBeNull();
    // This name is not in the ranking list, so the app cannot check its order
    await typeName('Lukas Weber{Enter}');
    await tap('1 Hinweis');
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Lukas Weber');
    expect(screen.getByText(/^Die App prüft nicht/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Auto-Sortieren' })).toBeNull();
  });

  it('does not check the lineup of a finished match', () => {
    openWizard(disciplinesWith({ '3HE': { homePlayers: ['Lukas Weber'] } }), {
      checkRules: false,
    });
    expect(screen.queryByText(/BLV-NRW|Hinweis|Fehler/)).toBeNull();
  });
});

describe('Opponent link', () => {
  it('says "kopiert" only when the browser has copied it', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue(null);
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, 'writeText');
    render(
      <OpponentLineupShareModal
        tie={makeTie()}
        seasonId="2026-27"
        token="abcdefghjkmn"
        guestLineup={null}
        onRevokeToken={async () => undefined}
        onClose={() => undefined}
      />,
    );
    copy.mockRejectedValueOnce(new Error('blocked'));
    const button = screen.getByRole('button', { name: 'Gegner-Link kopieren' });
    await user.click(button);
    expect(window.prompt).toHaveBeenCalledOnce();
    expect(button).toHaveTextContent('Gegner-Link kopieren');
    await user.click(button);
    expect(button).toHaveTextContent('Gegner-Link kopiert');
  });
});

describe('Lineup planner', () => {
  const ranked = (teamNumber: number, rank: number, name: string): RankedRosterEntry => {
    const [firstName = '', lastName = ''] = name.split(' ');
    return {
      id: `bvm-${teamNumber}-m-${rank}`,
      teamNumber,
      vrlRank: rank,
      rangCode: `${teamNumber}-${rank}`,
      teamLocalRank: rank,
      rank,
      gender: 'M',
      name,
      firstName,
      lastName,
      aktiv: true,
      bemerkungen: '',
    };
  };
  const roster = (teamNumber: number, names: string[], firstRank = 1): TeamRoster => ({
    teamId: `bvm-${teamNumber}`,
    season: '2026/27',
    men: names.map((name, i) => ranked(teamNumber, firstRank + i, name)),
    women: [],
  });
  const TEAM_6 = makeTeam({ id: 'bvm-6', number: 6, name: '1. BV Mülheim 6' });
  const TEAM_7 = makeTeam();
  const NAMES = ['Udo Eins', 'Ute Zwei', 'Uwe Drei', 'Ulf Vier', 'Uli Fünf'];

  function openPlanner({
    team = TEAM_7,
    names = NAMES,
    teamTies = [] as Tie[],
  }: { team?: Team; names?: string[]; teamTies?: Tie[] } = {}) {
    const rosters = new Map([
      ['bvm-6', roster(6, ['Eva Sechs', 'Max Sechs'])],
      ['bvm-7', roster(7, names, 11)],
    ]);
    const onApplyToTie = vi.fn(async (_tie: Tie) => undefined);
    const { unmount } = render(
      <LineupPlanner
        team={team}
        roster={rosters.get(team.id)}
        allTeams={[TEAM_6, TEAM_7]}
        rostersByTeamId={rosters}
        teamTies={teamTies}
        isArchivedSeason={false}
        isCaptainUnlocked
        onUnlockCaptain={() => undefined}
        onApplyToTie={onApplyToTie}
      />,
    );
    const user = userEvent.setup();
    const place = (label: string) => screen.getByLabelText<HTMLSelectElement>(label);
    return {
      user,
      onApplyToTie,
      close: unmount,
      tap: (name: string | RegExp) =>
        user.click(screen.getByRole('button', { name })),
      put: (label: string, name: string) =>
        user.selectOptions(
          place(label),
          within(place(label)).getByRole('option', { name: new RegExp(name) }),
        ),
      nameAt: (label: string) => place(label).selectedOptions[0]!.textContent,
    };
  }

  it('keeps a half-made plan when the captain opens another tab or loads the page again', async () => {
    const first = openPlanner();
    await first.tap(/Uli Fünf/);
    await first.put('1. HE Spieler/in', 'Uli Fünf');
    first.close();

    const second = openPlanner();
    expect(second.nameAt('1. HE Spieler/in')).toContain('Uli Fünf');
    expect(screen.getByText('5 Herren')).toBeVisible();
  });

  it('keeps the person when a data update changes the ranks', async () => {
    const first = openPlanner();
    await first.put('1. HE Spieler/in', 'Udo Eins');
    first.close();
    // A new player is the first of the list, so each rank and each ID moves
    const second = openPlanner({ names: ['Neu Neumann', ...NAMES] });
    expect(second.nameAt('1. HE Spieler/in')).toMatch(/Udo Eins \(7-12\)/);
  });

  it('has a plan of its own for each team', async () => {
    const first = openPlanner();
    await first.put('1. HE Spieler/in', 'Udo Eins');
    first.close();
    const other = openPlanner({ team: TEAM_6 });
    expect(other.nameAt('1. HE Spieler/in')).toContain('Noch offen');
    other.close();
    expect(openPlanner().nameAt('1. HE Spieler/in')).toContain('Udo Eins');
  });

  it('"Stammkräfte wählen" keeps the players who already have a place', async () => {
    const planner = openPlanner();
    await planner.tap(/Uli Fünf/);
    await planner.put('1. HE Spieler/in', 'Uli Fünf');
    await planner.tap(/^Stammkräfte/);
    expect(planner.nameAt('1. HE Spieler/in')).toContain('Uli Fünf');
    await planner.tap('Auswahl leeren');
    expect(planner.nameAt('1. HE Spieler/in')).toContain('Noch offen');
  });

  it('does not promise that a lineup follows all rules', async () => {
    const planner = openPlanner();
    await planner.put('1. HE Spieler/in', 'Udo Eins');
    const banner = screen.getByTestId('lineup-compliance-banner');
    expect(banner).toHaveTextContent('Bisher keine Regelfehler gefunden');
    expect(banner).toHaveTextContent('Die App prüft nicht');
    expect(banner).not.toHaveTextContent('regelkonform');
  });

  it('chooses the next match and asks before it changes names of a match with results', async () => {
    const past = makeTie({ id: 'past', scheduledAt: '2020-01-01T18:00:00+01:00' });
    const next = makeTie({
      id: 'next',
      scheduledAt: '2099-01-01T18:00:00+01:00',
      disciplines: disciplinesWith({ DD: WON }),
    });
    const planner = openPlanner({ teamTies: [past, next] });
    expect(screen.getByLabelText('Für welches Spiel?')).toHaveValue('next');

    await planner.put('1. HE Spieler/in', 'Udo Eins');
    confirm.mockReturnValue(false);
    await planner.tap('In den Spielbericht übernehmen');
    expect(planner.onApplyToTie).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await planner.tap('In den Spielbericht übernehmen');
    expect(planner.onApplyToTie).toHaveBeenCalledOnce();
  });
});

describe('Match page of a captain', () => {
  const OFFICIAL = makeTie({
    status: 'completed',
    syncSource: 'github-sync',
    scheduledAt: '2026-10-10T18:00:00+02:00',
    updatedAt: '2026-10-10T20:00:00.000Z',
    // The two men are in the wrong order. Nobody can change this any more.
    disciplines: disciplinesWith({
      '1HD': { ...WON, homePlayers: ['Lukas Weber', 'Max Richter'] },
      '1HE': { ...WON, homePlayers: ['Max Richter'] },
      '2HE': { ...WON, homePlayers: ['Lukas Weber'] },
    }),
  });

  const chooseWalkover = async (
    user: ReturnType<typeof userEvent.setup>,
    option: string,
  ) => user.selectOptions(screen.getByLabelText('Gesamtspiel Sonderwertung'), option);

  it('the back key asks before the wizard loses the names, and the page stays', async () => {
    const { user } = await openMatchAsCaptain(makeTie());
    await user.click(screen.getByRole('button', { name: /^Aufstellung \(alle 8/ }));
    await user.type(
      screen.getByLabelText('Anderen BVM-Spielernamen eingeben'),
      'Lukas Weber{Enter}',
    );
    confirm.mockReturnValue(false);
    await pressBack();
    expect(confirm).toHaveBeenLastCalledWith(
      'Die Aufstellung ist noch nicht gespeichert. Änderungen verwerfen?',
    );
    expect(
      screen.getByRole('button', { name: 'Spieler 1 entfernen' }),
    ).toBeInTheDocument();

    confirm.mockReturnValue(true);
    await pressBack();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('region', { name: 'Kapitän-Steuerung' })).toBeVisible();
  });

  it('a running match runs again when "Kampflos" is taken back', async () => {
    const { user, stored } = await openMatchAsCaptain(makeTie(), {
      status: 'live',
      disciplines: disciplinesWith({ '1HD': WON }),
    });
    await user.click(screen.getByRole('button', { name: /^Weitere Optionen/ }));
    await chooseWalkover(user, 'away_walkover_win');
    expect(stored()).toMatchObject({ status: 'completed' });
    await chooseWalkover(user, 'none');
    expect(stored()).toMatchObject({ status: 'live', tieWalkover: null });
    expect(
      screen.getByText('„Kampflos“ zurückgenommen. Der Status ist jetzt „Live“.'),
    ).toBeVisible();
  });

  it('the status and the total of turnier.de cannot be changed, and the app says so', async () => {
    const { user, stored } = await openMatchAsCaptain(OFFICIAL);
    const status = within(screen.getByRole('group', { name: 'Begegnungsstatus' }));
    expect(status.getByRole('button', { pressed: true })).toHaveTextContent('Beendet');
    await user.click(status.getByRole('button', { name: 'Live' }));
    expect(screen.getByText(/^Status und Wertung kommen von turnier.de/)).toBeVisible();
    expect(screen.queryByText('Status auf „Live“ gesetzt.')).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Weitere Optionen/ }));
    await chooseWalkover(user, 'home_walkover_win');
    expect(stored()).toBeUndefined();
  });

  it('a finished match has no warning about its lineup', async () => {
    await openMatchAsCaptain(OFFICIAL);
    expect(screen.queryByText(/BLV-NRW.Hinweis/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Auto-Sortieren' })).toBeNull();
  });

  it('asks before it changes an official result and brings it back with a reset', async () => {
    const { user, stored } = await openMatchAsCaptain(OFFICIAL);
    await user.click(
      screen.getByRole('button', {
        name: /^1\. Herrendoppel.*Zum Zählen öffnen/,
      }),
    );
    confirm.mockReturnValue(false);
    await user.click(screen.getByRole('button', { name: 'Gast -1' }));
    expect(stored()).toBeUndefined();
    confirm.mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: 'Gast -1' }));
    expect(stored()?.disciplines[0]?.sets).toEqual(sets('21:15', '21:17'));
    await user.click(screen.getByRole('button', { name: 'Fertig' }));

    await user.click(screen.getByRole('button', { name: /^Weitere Optionen/ }));
    await user.click(screen.getByRole('button', { name: 'Begegnung zurücksetzen' }));
    expect(
      await screen.findByText(
        'Eingaben gelöscht. Es gilt wieder der Stand von turnier.de.',
      ),
    ).toBeVisible();
    expect(stored()).toBeUndefined();
    expect(screen.queryAllByRole('button', { name: /21 zu 17/ })).toEqual([]);
    expect(screen.getAllByRole('button', { name: /21 zu 18/ })).not.toEqual([]);
  });

  it('says that the signed report no longer fits after a correction', async () => {
    const finished = {
      status: 'completed' as const,
      disciplines: emptyDisciplines().map((d) => ({ ...d, ...WON })),
    };
    const tie = makeTie(finished);
    const signature = { width: 1, height: 1, strokes: [], signedAt: tie.updatedAt };
    saveReport(tie.id, {
      details: EMPTY_REPORT_DETAILS,
      protestSignatures: {},
      signed: {
        content: buildReportContent({
          tie,
          team: TEAM,
          venue: HOME_HALL,
          rosters: [],
          details: EMPTY_REPORT_DETAILS,
        }),
        fingerprint: '',
        signatures: { home: signature, away: signature } as never,
      },
    });
    const { user } = await openMatchAsCaptain(makeTie(), finished);
    expect(screen.getByText('Spielbericht unterschrieben.')).toBeVisible();
    await user.click(
      screen.getByRole('button', {
        name: /^1\. Herrendoppel.*Zum Zählen öffnen/,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Gast -1' }));
    await user.click(screen.getByRole('button', { name: 'Fertig' }));
    expect(screen.getByText('Nach der Unterschrift geändert.')).toBeInTheDocument();
  });

  it('tells a screen reader that the PIN is wrong', async () => {
    stubLeagueFetch({ ties: [makeTie()] });
    window.location.hash = `#/match/${makeTie().id}`;
    render(<App />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Live-Eingabe/ }));
    const input = await screen.findByLabelText('Team-PIN');
    await user.type(input, '1234');
    await user.click(screen.getByRole('button', { name: 'Entsperren' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Diese PIN stimmt nicht');
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription(/Diese PIN stimmt nicht/);
  });
});
