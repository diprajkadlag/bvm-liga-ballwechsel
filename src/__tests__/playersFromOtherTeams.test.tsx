import { fireEvent, render, screen, within } from '@testing-library/react';
import { load } from 'cheerio';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- the sync script is plain JavaScript without types
import { parsePlayerLists } from '../../scripts/sync-schedule.mjs';
import { Roster } from '../components/season/Roster';
import { TeamRosterSchema } from '../domain/schemas';
import type { RankedRosterEntry, Team, TeamRoster } from '../types/domain';
import {
  autoOrderHerrendoppel,
  createEmptyLineupAssignment,
  validateLineup,
} from '../utils/lineupRules';

type Row = [code: string, name: string, id: string, active?: 'Ja' | 'Nein'];

/** Same structure as teamrankingplayers.aspx on dbv.turnier.de. */
function table(caption: string, rounds: Record<string, Row[]>): string {
  const body = Object.entries(rounds)
    .map(
      ([round, rows]) =>
        `<tr><th colspan="9">${round}</th></tr>` +
        rows
          .map(
            ([code, name, id, active = 'Ja']) =>
              `<tr><td>${code}</td><td></td><td id="playercell"><a href="/sport/player.aspx?player=1">${name}</a></td>` +
              `<td class="flagcell"></td><td>${id}</td><td>2011</td><td>${active}</td><td></td><td></td></tr>`,
          )
          .join(''),
    )
    .join('');
  return `<table class="ruler"><caption> ${caption} </caption><thead><tr><td>lfd. Nr.</td><td></td><td>Spieler</td><td></td><td>Spieler-ID</td><td>GJahr</td><td>Aktiv</td><td>Bemerkungen</td><td>Herkunftsverein</td></tr></thead><tbody>${body}</tbody></table>`;
}

const page = (own: string, other: string) =>
  load(
    `<h3>Spieler</h3>${own}<h3>Spieler aus anderen Mannschaften</h3>${other}`,
  );

const TEAMS = [
  { id: 'bvm-3', teamNum: 3, badgeCode: '3' },
  { id: 'bvm-5', teamNum: 5, badgeCode: '5' },
  { id: 'bvm-6', teamNum: 6, badgeCode: '6' },
  { id: 'bvm-j1', teamNum: 1, badgeCode: 'J1' },
  { id: 'bvm-m3', teamNum: 6, badgeCode: 'M3' },
];
const team = (id: string) => TEAMS.find((t) => t.id === id)!;

describe('player page of dbv.turnier.de', () => {
  it('reads the own list and "Spieler aus anderen Mannschaften" separately', () => {
    const lists = parsePlayerLists(
      page(
        table('Herren', { Hinrunde: [['5-31', 'Berg, Jonas', '01-1']] }) +
          table('Damen', { Hinrunde: [['5-18', 'Vogt, Mia Lou', '01-2']] }),
        table('Herren', {
          Hinrunde: [
            ['6-42', 'Kurz, Emil', '01-3'],
            ['7-61', 'Lang, Paul', '01-4', 'Nein'],
          ],
        }) + table('Damen', { Hinrunde: [['6-23', 'Roth, Ida', '01-5']] }),
      ),
      team('bvm-5'),
      TEAMS,
    );
    expect(lists.men.map((p: RankedRosterEntry) => p.name)).toEqual([
      'Jonas Berg',
    ]);
    expect(lists.women[0]).toMatchObject({ name: 'Mia Lou Vogt', vrlRank: 18 });
    expect(lists.fromOtherTeams.men).toMatchObject([
      { name: 'Emil Kurz', rangCode: '6-42', teamNumber: 6, aktiv: true },
      { name: 'Paul Lang', rangCode: '7-61', teamNumber: 7, aktiv: false },
    ]);
    expect(lists.fromOtherTeams.women).toMatchObject([
      { name: 'Ida Roth', rangCode: '6-23', gender: 'F' },
    ]);
    // Player ids and years of birth never reach the public files.
    expect(JSON.stringify(lists)).not.toMatch(/01-\d|2011/);
    expect(() =>
      TeamRosterSchema.parse({ teamId: 'bvm-5', season: '2026-27', ...lists }),
    ).not.toThrow();
  });

  it('leaves the second list out when nobody helped', () => {
    const lists = parsePlayerLists(
      page(
        table('Herren', { Hinrunde: [['5-31', 'Berg, Jonas', '01-1']] }),
        table('Herren', { Hinrunde: [] }),
      ),
      team('bvm-5'),
      TEAMS,
    );
    expect(lists).not.toHaveProperty('fromOtherTeams');
  });

  it('reads the club rank and the doubles rank from "3-13-D14"', () => {
    const { men } = parsePlayerLists(
      page(
        table('Herren', { Hinrunde: [['3-13-D14', 'Berg, Jonas', '01-1']] }),
        '',
      ),
      team('bvm-3'),
      TEAMS,
    );
    expect(men[0]).toMatchObject({
      vrlRank: 13,
      doublesRank: 14,
      rangCode: '3-13-D14',
      teamLocalRank: 1,
    });
  });

  it('shows the numbers of the Rückrunde when it exists', () => {
    const { men } = parsePlayerLists(
      page(
        table('Herren', {
          Hinrunde: [
            ['J1-1', 'Berg, Jonas', '01-1'],
            ['J1-2', 'Kurz, Emil', '01-3'],
          ],
          Rückrunde: [
            ['J1-1', 'Kurz, Emil', '01-3'],
            ['J1-2', 'Berg, Jonas', '01-1'],
          ],
        }),
        '',
      ),
      team('bvm-j1'),
      TEAMS,
    );
    expect(
      men.map((p: RankedRosterEntry) => `${p.rangCode} ${p.name}`),
    ).toEqual(['J1-1 Emil Kurz', 'J1-2 Jonas Berg']);
  });

  it('shows each person once, with the number of the same age class', () => {
    const lists = parsePlayerLists(
      page(
        table('Herren', { Hinrunde: [['J1-1', 'Berg, Jonas', '01-1']] }),
        table('Herren', {
          Hinrunde: [
            ['6-54', 'Kurz, Emil', '01-3'],
            ['M3-38', 'Kurz, Emil', '01-3'],
            ['6-50', 'Berg, Jonas', '01-1'],
          ],
        }),
      ),
      team('bvm-j1'),
      TEAMS,
    );
    expect(lists.fromOtherTeams.men).toMatchObject([
      { name: 'Emil Kurz', rangCode: 'M3-38', teamNumber: 6 },
    ]);
    expect(lists.fromOtherTeams.men).toHaveLength(1);
  });
});

function player(
  name: string,
  rangCode: string,
  extra: Partial<RankedRosterEntry> = {},
): RankedRosterEntry {
  const [firstName = '', lastName = ''] = name.split(' ');
  const [, teamNumber, vrlRank, doubles] =
    rangCode.match(/^(\d+)-(\d+)(?:-D(\d+))?$/) ?? [];
  return {
    id: name,
    teamNumber: Number(teamNumber),
    vrlRank: Number(vrlRank),
    ...(doubles ? { doublesRank: Number(doubles) } : {}),
    rangCode,
    teamLocalRank: 1,
    rank: 1,
    gender: 'M',
    name,
    firstName,
    lastName,
    aktiv: true,
    bemerkungen: '',
    ...extra,
  };
}

describe('order of the two Herrendoppel', () => {
  it('uses the doubles rank when the club has a separate list', () => {
    const lineup = createEmptyLineupAssignment();
    // Singles ranks: 27 against 33. Doubles ranks: 29 against 30.
    lineup['1HD'] = [player('A Eins', '3-13-D14'), player('B Zwei', '3-14-D15')];
    lineup['2HD'] = [player('C Drei', '3-16-D17'), player('D Vier', '3-17-D13')];
    const { hdComparison } = validateLineup(lineup, 3);
    expect(hdComparison).toMatchObject({
      hd1Sum: 29,
      hd2Sum: 30,
      status: 'valid',
    });

    // Here only the doubles ranks say that the pairs are in the wrong order.
    lineup['1HD'] = [player('A Eins', '3-13-D16'), player('B Zwei', '3-14-D17')];
    lineup['2HD'] = [player('C Drei', '3-15-D13'), player('D Vier', '3-16-D14')];
    expect(validateLineup(lineup, 3).hdComparison.status).toBe('swapped_error');
    expect(autoOrderHerrendoppel(lineup)['1HD'][0]?.name).toBe('C Drei');
  });

  it('puts the best-ranked man into the 1. HD when the sums are equal', () => {
    const withBest = [player('A Eins', '7-53'), player('D Vier', '7-56')];
    const other = [player('B Zwei', '7-54'), player('C Drei', '7-55')];

    const right = createEmptyLineupAssignment();
    right['1HD'] = withBest;
    right['2HD'] = other;
    const ok = validateLineup(right, 7);
    expect(ok.isValid).toBe(true);
    expect(ok.hdComparison.status).toBe('equal');
    expect(autoOrderHerrendoppel(right)).toBe(right);

    const wrong = createEmptyLineupAssignment();
    wrong['1HD'] = other;
    wrong['2HD'] = withBest;
    const bad = validateLineup(wrong, 7);
    expect(bad.isValid).toBe(false);
    expect(bad.errors[0]).toMatchObject({ code: 'hd_order' });
    expect(bad.errors[0]?.message).toContain('A Eins (7-53)');
    expect(autoOrderHerrendoppel(wrong)['1HD']).toEqual(withBest);
  });
});

describe('Meldeliste', () => {
  const roster: TeamRoster = {
    teamId: 'bvm-5',
    season: '2026-27',
    men: [player('Jonas Berg', '5-31')],
    women: [player('Mia Vogt', '5-18', { gender: 'F' })],
    fromOtherTeams: {
      men: [
        player('Emil Kurz', '6-42'),
        player('Paul Lang', '7-61', { aktiv: false }),
      ],
      women: [],
    },
  };
  const renderPanel = (value: TeamRoster) =>
    render(
      <Roster
        roster={value}
        team={{ id: 'bvm-5', category: 'senioren' } as Team}
        ties={[]}
        nameMode="full"
        onOpenStats={() => {}}
      />,
    );

  it('lists the players of other teams below the own players', () => {
    renderPanel(roster);
    const heading = screen.getByRole('heading', {
      name: 'Spieler aus anderen Mannschaften',
    });
    const section = heading.closest('section')!;
    expect(within(section).getByText('Emil Kurz')).toBeInTheDocument();
    expect(
      within(section).getByText(
        (text) => text.replaceAll('\u2060', '') === 'Rang 6-42',
      ),
    ).toBeInTheDocument();
    expect(within(section).queryByText('Jonas Berg')).toBeNull();
    // No empty box for women when only men helped.
    expect(within(section).queryByText('Damen')).toBeNull();
  });

  it('counts and hides inactive players of other teams too', () => {
    renderPanel(roster);
    expect(screen.queryByText('Paul Lang')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: /1 inaktiv/ }));
    expect(screen.getByText('Paul Lang')).toBeInTheDocument();
  });

  it('shows no extra section when nobody helped', () => {
    renderPanel({ ...roster, fromOtherTeams: undefined });
    expect(
      screen.queryByText('Spieler aus anderen Mannschaften'),
    ).toBeNull();
  });
});
