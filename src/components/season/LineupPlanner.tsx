import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button } from '../../design/Button';
import { SelectField, Switch } from '../../design/Field';
import { clock, dayShort, glueNumber, glueRank } from '../../design/format';
import { Icon } from '../../design/Icon';
import { nameClass } from '../../design/MatchCard';
import { Empty, Note } from '../../design/States';
import { createEmptyDisciplines } from '../../domain/scoring';
import { isCurrentOrAhead } from '../../domain/tieStatus';
import {
  DISCIPLINE_META,
  DISCIPLINE_ORDER,
  type RankedRosterEntry,
  type StandardDisciplineCode,
  type Team,
  type TeamRoster,
  type Tie,
} from '../../types/domain';
import {
  applyAssignmentToDisciplines,
  autoSortLineup,
  createEmptyLineupAssignment,
  describeLineupCheck,
  formatLineupForWhatsApp,
  lookupRosterPlayerByName,
  lowerTeamsOf,
  swapHerrendoppel,
  teamCodeOf,
  UNCHECKED_RULES_NOTE,
  validateLineup,
  type HdComparison,
  type LineupAssignment,
  type LineupValidationResult,
} from '../../utils/lineupRules';
import { buildPlayerRecordMap } from '../../utils/playerStats';
import { copyText } from '../../utils/shareLink';

const NEEDED = { men: 4, women: 2 };

interface Squad {
  men: RankedRosterEntry[];
  women: RankedRosterEntry[];
}

interface StoredPlan {
  selected: string[];
  lineup: Partial<Record<StandardDisciplineCode, string[]>>;
}

function readPlan(key: string): StoredPlan | null {
  try {
    const plan = JSON.parse(localStorage.getItem(key) ?? 'null') as StoredPlan | null;
    return Array.isArray(plan?.selected) && plan.lineup ? plan : null;
  } catch {
    return null;
  }
}

interface LineupPlannerProps {
  team: Team;
  roster: TeamRoster | undefined;
  allTeams: readonly Team[];
  rostersByTeamId: Map<string, TeamRoster>;
  teamTies: readonly Tie[];
  isArchivedSeason: boolean;
  isCaptainUnlocked: boolean;
  onUnlockCaptain: () => void;
  onApplyToTie: (tie: Tie) => Promise<unknown>;
}

/** Plans who plays which discipline and checks the order rules of the league. */
export function LineupPlanner(props: LineupPlannerProps) {
  const { team, roster } = props;
  if (!roster || (roster.men.length === 0 && roster.women.length === 0)) {
    return (
      <Empty title="Ohne Meldeliste kein Planer">
        Für {team.shortName} liegt keine Meldeliste vor. Der Planer braucht die Platzziffern
        aus dieser Liste.
      </Empty>
    );
  }
  const planKey = `bvm_ballw_plan_${roster.season}_${team.id}`;
  return <PlannerBody key={planKey} {...props} planKey={planKey} roster={roster} />;
}

function PlannerBody({
  planKey,
  team,
  roster,
  allTeams,
  rostersByTeamId,
  teamTies,
  isArchivedSeason,
  isCaptainUnlocked,
  onUnlockCaptain,
  onApplyToTie,
}: LineupPlannerProps & { planKey: string; roster: TeamRoster }) {
  const teamsList = useMemo(() => [...allTeams], [allTeams]);

  // Survives another tab, another page and a reload. `null`: default regular players.
  const [plan, setPlan] = useState(() => readPlan(planKey));
  const [openLists, setOpenLists] = useState<readonly string[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [showLower, setShowLower] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [notice, setNotice] = useState<{ place: 'order' | 'share'; text: string } | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const defaultPlayers = useMemo(
    () => [
      ...roster.men.filter((p) => p.aktiv).slice(0, NEEDED.men),
      ...roster.women.filter((p) => p.aktiv).slice(0, NEEDED.women),
    ],
    [roster],
  );

  const { selected, lineup } = useMemo(() => {
    const find = (name = '') =>
      lookupRosterPlayerByName(name, team.id, rostersByTeamId, teamsList);
    const assignment = createEmptyLineupAssignment();
    for (const code of DISCIPLINE_ORDER) {
      assignment[code] = assignment[code].map((_, i) => find(plan?.lineup[code]?.[i]));
    }
    return {
      selected: plan
        ? plan.selected.flatMap((name) => find(name) ?? [])
        : defaultPlayers,
      lineup: assignment,
    };
  }, [plan, defaultPlayers, team.id, rostersByTeamId, teamsList]);

  const savePlan = (players: RankedRosterEntry[], nextLineup: LineupAssignment) => {
    const next: StoredPlan = {
      selected: [...new Set(players.map((p) => p.name))],
      lineup: Object.fromEntries(
        DISCIPLINE_ORDER.map((code) => [
          code,
          nextLineup[code].map((p) => p?.name ?? ''),
        ]),
      ),
    };
    setPlan(next);
    try {
      localStorage.setItem(planKey, JSON.stringify(next));
    } catch {
      // Without storage the plan stays until the captain leaves this tab
    }
  };

  // Players of lower teams may help out in higher ones (youth-aware order)
  const lower = useMemo<Squad>(() => {
    const rosters = lowerTeamsOf(team, teamsList).flatMap(
      (item) => rostersByTeamId.get(item.id) ?? [],
    );
    return {
      men: rosters.flatMap((item) => item.men),
      women: rosters.flatMap((item) => item.women),
    };
  }, [teamsList, rostersByTeamId, team]);

  // Who already played this season? They come first, the others on demand.
  const records = useMemo(
    () => buildPlayerRecordMap([...teamTies], team.id),
    [team.id, teamTies],
  );

  const targets = useMemo(() => {
    const coming = teamTies.filter((t) => t.status === 'scheduled' || t.status === 'live');
    return [...(coming.length > 0 ? coming : teamTies)].sort((a, b) =>
      a.scheduledAt.localeCompare(b.scheduledAt),
    );
  }, [teamTies]);

  useEffect(() => {
    if (!targets.some((t) => t.id === targetId)) {
      const next = targets.find((t) => isCurrentOrAhead(t)) ?? targets[0];
      setTargetId(next?.id ?? '');
    }
  }, [targets, targetId]);

  const target = targets.find((tie) => tie.id === targetId) ?? targets[0];

  const check = useMemo(
    () => validateLineup(lineup, team.number, team, teamsList),
    [lineup, team, teamsList],
  );
  const verdict = describeLineupCheck(check);

  const isYouth = team.category === 'jugend';
  const words = isYouth
    ? { men: 'Jungen', women: 'Mädchen' }
    : { men: 'Herren', women: 'Damen' };
  const visible = (list: RankedRosterEntry[]) =>
    showInactive ? list : list.filter((player) => player.aktiv);
  const hasInactive = [
    ...roster.men,
    ...roster.women,
    ...lower.men,
    ...lower.women,
  ].some((player) => !player.aktiv);

  const [men, women] = useMemo(() => {
    const sorted = [...selected].sort(
      (a, b) => a.vrlRank - b.vrlRank || a.teamNumber - b.teamNumber,
    );
    return [
      sorted.filter((player) => player.gender === 'M'),
      sorted.filter((player) => player.gender === 'F'),
    ] as const;
  }, [selected]);

  const isSelected = (player: RankedRosterEntry) =>
    selected.some((p) => p.name === player.name);

  const togglePresent = (player: RankedRosterEntry) => {
    if (!isSelected(player)) {
      savePlan([...selected, player], lineup);
      return;
    }
    const nextLineup: LineupAssignment = { ...lineup };
    for (const code of DISCIPLINE_ORDER) {
      nextLineup[code] = nextLineup[code].map((p) =>
        p?.name === player.name ? null : p,
      );
    }
    savePlan(
      selected.filter((p) => p.name !== player.name),
      nextLineup,
    );
  };

  const place = (code: StandardDisciplineCode, slot: number, playerId: string) => {
    const player = selected.find((p) => p.id === playerId) ?? null;
    savePlan(selected, {
      ...lineup,
      [code]: lineup[code].map((entry, index) => (index === slot ? player : entry)),
    });
  };

  const handleSelectDefaults = () => {
    // Players who already have a place stay, otherwise their place looks empty
    const planned = Object.values(lineup)
      .flat()
      .filter((p): p is RankedRosterEntry => p !== null);
    savePlan([...defaultPlayers, ...planned], lineup);
  };

  const copy = async () => {
    const text = formatLineupForWhatsApp({
      teamName: team.shortName,
      opponentName: target?.opponentName,
      matchDateLabel: target && `${dayShort(target.scheduledAt)}, ${clock(target.scheduledAt)}`,
      assignment: lineup,
      validation: check,
    });
    if (await copyText(text, 'Text für WhatsApp kopieren:')) {
      setNotice({
        place: 'share',
        text: 'Aufstellung kopiert. Füge sie jetzt in WhatsApp ein.',
      });
    }
  };

  const apply = async () => {
    if (!target) return;
    const hasResults = target.disciplines.some(
      (d) => d.sets.length > 0 || d.outcome !== 'pending',
    );
    if (
      hasResults &&
      !window.confirm(
        'Diese Begegnung hat schon Ergebnisse. Die Namen dort trotzdem ersetzen?',
      )
    ) {
      return;
    }
    setIsApplying(true);
    try {
      const base = createEmptyDisciplines().map(
        (empty) => target.disciplines.find((d) => d.code === empty.code) ?? empty,
      );
      await onApplyToTie({
        ...target,
        disciplines: applyAssignmentToDisciplines(base, lineup, target.isHome),
      });
      setNotice({
        place: 'share',
        text: `Aufstellung steht im Spielbericht gegen ${target.opponentName}.${
          check.filledSlots < check.totalSlots ? ' Leere Plätze blieben dort unverändert.' : ''
        }`,
      });
    } finally {
      setIsApplying(false);
    }
  };

  const chips = (title: string, list: RankedRosterEntry[]) => {
    if (list.length === 0) return null;
    const likely = list.filter(
      (player, index) => index < 6 || isSelected(player) || records.has(player.name),
    );
    const isShort = !openLists.includes(title) && list.length - likely.length > 2;
    return (
      <div role="group" aria-label={title}>
        <h3 className="mb-2 font-semibold">{title}</h3>
        <div className="flex flex-wrap gap-2">
          {(isShort ? likely : list).map((player) => (
            <button
              key={player.id}
              type="button"
              className="bw-chip"
              aria-pressed={isSelected(player)}
              onClick={() => togglePresent(player)}
            >
              {player.name}
              <span className="bw-chip-count">
                {player.rangCode}
                {!player.aktiv && ', inaktiv'}
              </span>
            </button>
          ))}
        </div>
        {isShort && (
          <Button
            kind="quiet"
            className="mt-1"
            onClick={() => setOpenLists([...openLists, title])}
          >
            Alle {list.length} zeigen
          </Button>
        )}
      </div>
    );
  };

  return (
    <div>
      <section>
        <h2 className="bw-title">1. Wer ist dabei?</h2>
        <p className="mt-1 text-ink-soft">
          Tippe alle an, die spielen können. Du brauchst {NEEDED.men} {words.men} und{' '}
          {NEEDED.women} {words.women}.
        </p>
        <p className="mt-4 flex flex-wrap gap-x-5 font-semibold" aria-live="polite">
          <Tally value={men.length} needed={NEEDED.men} word={words.men} />
          <Tally value={women.length} needed={NEEDED.women} word={words.women} />
        </p>
        <div className="mt-5 grid gap-6 lg:grid-cols-2 lg:gap-x-16">
          {chips(words.men, visible(roster.men))}
          {chips(words.women, visible(roster.women))}
          {showLower && chips(`Ersatz, ${words.men}`, visible(lower.men))}
          {showLower && chips(`Ersatz, ${words.women}`, visible(lower.women))}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-1">
          {lower.men.length + lower.women.length > 0 && (
            <Switch
              label="Ersatz aus unterer Mannschaft"
              isOn={showLower}
              onChange={setShowLower}
            />
          )}
          {hasInactive && (
            <Switch label="Inaktive anzeigen" isOn={showInactive} onChange={setShowInactive} />
          )}
          <Button kind="quiet" onClick={handleSelectDefaults}>
            Stammkräfte wählen
          </Button>
          <Button
            kind="quiet"
            onClick={() => savePlan([], createEmptyLineupAssignment())}
          >
            Auswahl leeren
          </Button>
        </div>
      </section>

      <section className="bw-section">
        <h2 className="bw-title">2. Wer spielt was?</h2>
        <p className="mt-1 text-ink-soft">
          Jede Person darf höchstens zweimal spielen, aber nicht zweimal im Einzel und nicht in
          beiden Herrendoppeln.
        </p>
        <div className="bw-lineup">
          {DISCIPLINE_ORDER.map((code) => {
            const meta = DISCIPLINE_META[code];
            const hasError = check.errors.some((issue) => issue.disciplines.includes(code));
            return (
              <div
                key={code}
                role="group"
                aria-label={meta.fullLabel}
                className={`bw-lineup-row ${meta.playerSlots === 1 ? 'is-single' : ''}`}
              >
                <span className="bw-lineup-code">
                  {meta.shortLabel}
                  {hasError && (
                    <>
                      <Icon name="warning" size={18} className="text-bvm" />
                      <span className="sr-only">, Fehler</span>
                    </>
                  )}
                </span>
                <span className="grid min-w-0 gap-2">
                  {lineup[code].map((chosen, slot) => {
                    const isWoman =
                      code === 'GD' ? slot === 1 : !meta.allowedGenders.includes('m');
                    return (
                      <SelectField
                        key={slot}
                        label={`${meta.shortLabel} ${slotName(code, slot, meta.playerSlots)}`}
                        isLabelHidden
                        value={chosen?.id ?? ''}
                        onChange={(event) => place(code, slot, event.target.value)}
                      >
                        <option value="">Noch offen</option>
                        {(isWoman ? women : men).map((player) => (
                          <option key={player.id} value={player.id}>
                            {optionText(
                              player,
                              player.id === chosen?.id
                                ? 0
                                : (check.usageCounts.get(player.id) ?? 0),
                              roster,
                            )}
                          </option>
                        ))}
                      </SelectField>
                    );
                  })}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="bw-section">
        <h2 className="bw-title">3. Stimmt die Reihenfolge?</h2>
        <PairOrder order={check.hdComparison} />
        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            icon="sort"
            onClick={() => {
              savePlan(selected, autoSortLineup(lineup));
              setNotice({
                place: 'order',
                text: 'Herrendoppel und Herreneinzel stehen jetzt nach der Rangliste.',
              });
            }}
          >
            Nach Rangliste sortieren
          </Button>
          <Button
            icon="swap"
            onClick={() => {
              savePlan(selected, swapHerrendoppel(lineup));
              setNotice({
                place: 'order',
                text: '1. HD und 2. HD sind getauscht.',
              });
            }}
          >
            1. und 2. HD tauschen
          </Button>
        </div>
        {notice?.place === 'order' && (
          <p role="status" className="mt-3 text-ink-soft">
            {notice.text}
          </p>
        )}
        <div className="mt-5" data-testid="lineup-compliance-banner">
          <Verdict check={check} verdict={verdict} />
        </div>
      </section>

      <section className="bw-section">
        <h2 className="bw-title">4. Aufstellung weitergeben</h2>
        <div className="mt-4 grid max-w-[34rem] gap-4">
          <SelectField
            id="planner-target-tie"
            label="Für welches Spiel?"
            value={target?.id ?? ''}
            disabled={targets.length === 0}
            onChange={(event) => setTargetId(event.target.value)}
          >
            {targets.length === 0 && <option value="">Keine Spiele hinterlegt</option>}
            {targets.map((tie) => (
              <option key={tie.id} value={tie.id}>
                {dayShort(tie.scheduledAt)} {tie.isHome ? 'gegen' : 'bei'}{' '}
                {glueNumber(tie.opponentName)}
              </option>
            ))}
          </SelectField>
          <div className="flex flex-wrap gap-2">
            {!isArchivedSeason && (
              <Button
                kind="main"
                icon={isCaptainUnlocked ? 'check' : 'captain'}
                disabled={
                  isApplying || (isCaptainUnlocked && (!target || verdict.tone === 'empty'))
                }
                onClick={isCaptainUnlocked ? () => void apply() : onUnlockCaptain}
              >
                {isApplying ? 'Wird übernommen' : 'In den Spielbericht übernehmen'}
              </Button>
            )}
            <Button icon="copy" onClick={() => void copy()}>
              Für WhatsApp kopieren
            </Button>
          </div>
          {notice?.place === 'share' ? (
            <Note tone="good" isStatus>
              {notice.text}
            </Note>
          ) : (
            !isArchivedSeason &&
            !isCaptainUnlocked && (
              <p className="bw-small">Für den Spielbericht brauchst du die Team-PIN.</p>
            )
          )}
        </div>
      </section>
    </div>
  );
}

function slotName(code: StandardDisciplineCode, slot: number, slots: number): string {
  if (code === 'GD') return slot === 0 ? 'Herr' : 'Dame';
  return slots === 2 ? `Spieler ${slot + 1}` : 'Spieler/in';
}

function optionText(player: RankedRosterEntry, used: number, roster: TeamRoster): string {
  const isOwn = roster.men.includes(player) || roster.women.includes(player);
  return [
    `${player.name} (${player.rangCode})`,
    used > 0 ? `schon ${used}×` : null,
    player.aktiv ? null : 'inaktiv',
    isOwn ? null : `Team ${teamCodeOf(player)}`,
  ]
    .filter(Boolean)
    .join(', ');
}

function Tally({ value, needed, word }: { value: number; needed: number; word: string }) {
  const isEnough = value >= needed;
  return (
    <span className="inline-flex items-center gap-1.5">
      {isEnough && <Icon name="check" size={18} />}
      {isEnough ? `${value} ${word}` : `${value} von ${needed} ${word}`}
    </span>
  );
}

/**
 * Both men's doubles at the net with the sum of their ranks. The pair with the
 * smaller sum must play the first doubles. With equal sums, the best-ranked man
 * plays in 1. HD (SpO Anlage 3, Nr. 2.6).
 */
function PairOrder({ order }: { order: HdComparison }) {
  const { status, hd1Sum, hd2Sum } = order;
  const sign = { incomplete: '', valid: '<', equal: '=', swapped_error: '>' }[status];
  const isStarted = [...order.hd1Players, ...order.hd2Players].some(Boolean);
  const spoken: Record<HdComparison['status'], ReactNode> = {
    incomplete: 'Das Herrendoppel mit der kleineren Summe der Platzziffern spielt 1. HD.',
    valid: 'Richtig: Das 1. HD hat die kleinere Summe.',
    equal: `Gleiche Platzziffernsumme (${hd1Sum}): Der bestplatzierte Herr spielt im 1. HD. Die Reihenfolge stimmt.`,
    swapped_error:
      hd1Sum === hd2Sum
        ? `Gleiche Platzziffernsumme (${hd1Sum}): Der bestplatzierte Herr muss im 1. HD spielen — muss getauscht werden!`
        : `2. HD (${hd2Sum}) hat eine niedrigere Platzziffernsumme als 1. HD (${hd1Sum}) — muss getauscht werden!`,
  };
  if (!isStarted) return <p className="mt-1 text-ink-soft">{spoken.incomplete}</p>;
  return (
    <div data-testid="hd-sum-comparison" className="bw-pairs" data-status={status}>
      <div className="bw-names">
        <PairName title="1. HD" players={order.hd1Players} sum={hd1Sum} />
        <span className="bw-pairs-sums" aria-hidden="true">
          <span className={status === 'valid' ? 'is-first' : undefined}>{hd1Sum ?? '?'}</span>
          <span className="bw-pairs-sign">{sign}</span>
          <span className={status === 'swapped_error' ? 'is-first' : undefined}>
            {hd2Sum ?? '?'}
          </span>
        </span>
        <PairName title="2. HD" players={order.hd2Players} sum={hd2Sum} />
      </div>
      <p className="mt-2 text-center font-medium">{spoken[status]}</p>
    </div>
  );
}

function PairName({
  title,
  players,
  sum,
}: {
  title: string;
  players: (RankedRosterEntry | null)[];
  sum: number | null;
}) {
  return (
    <span className="bw-pair">
      <span className="block font-semibold">{title}</span>
      {players.map((player, index) => (
        <span key={index} className={`bw-small block ${nameClass(player?.name ?? '')}`}>
          {player ? glueRank(`${player.name} (${player.rangCode})`) : 'offen'}
        </span>
      ))}
      <span className="sr-only">{sum === null ? 'Summe offen' : `Summe ${sum}`}</span>
    </span>
  );
}

/** All results of the rule check in one place. */
function Verdict({
  check,
  verdict,
}: {
  check: LineupValidationResult;
  verdict: ReturnType<typeof describeLineupCheck>;
}) {
  const seats = `${check.filledSlots} von ${check.totalSlots} Plätzen besetzt`;
  if (verdict.tone === 'empty') {
    return <Note>Noch niemand eingetragen. Wähle oben zuerst die Herrendoppel.</Note>;
  }
  const tone =
    verdict.tone === 'error'
      ? 'bad'
      : verdict.tone === 'warning'
        ? 'warning'
        : 'good';
  return (
    <Note tone={tone}>
      <p className="font-semibold">{verdict.title}</p>
      <p>{seats}</p>
      {check.issues.length > 0 && (
        <ul className="mt-2 list-disc space-y-1.5 pl-4">
          {check.issues.map((issue, index) => (
            <li key={`${issue.code}-${index}`}>{glueRank(issue.message)}</li>
          ))}
        </ul>
      )}
      <p className="bw-small mt-2">{UNCHECKED_RULES_NOTE}</p>
    </Note>
  );
}
