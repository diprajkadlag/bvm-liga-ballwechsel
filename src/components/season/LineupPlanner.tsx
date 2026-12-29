import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '../../design/Button';
import { SelectField, Switch } from '../../design/Field';
import { clock, count, dayShort, glueNumber, glueRank } from '../../design/format';
import { Icon } from '../../design/Icon';
import { nameClass } from '../../design/MatchCard';
import { Empty, Note } from '../../design/States';
import { createEmptyDisciplines } from '../../domain/scoring';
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
  formatLineupForWhatsApp,
  swapHerrendoppel,
  validateLineup,
  type HdComparison,
  type LineupAssignment,
  type LineupValidationResult,
} from '../../utils/lineupRules';
import { buildPlayerRecordMap } from '../../utils/playerStats';

const NEEDED = { men: 4, women: 2 };

interface Squad {
  men: RankedRosterEntry[];
  women: RankedRosterEntry[];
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
export function LineupPlanner({
  team,
  roster,
  allTeams,
  rostersByTeamId,
  teamTies,
  isArchivedSeason,
  isCaptainUnlocked,
  onUnlockCaptain,
  onApplyToTie,
}: LineupPlannerProps) {
  const own = useMemo<Squad>(
    () => ({ men: roster?.men ?? [], women: roster?.women ?? [] }),
    [roster],
  );
  // Players of a lower team may help out in a higher one
  const lower = useMemo<Squad>(() => {
    const rosters = allTeams
      .filter((item) => item.category === team.category && item.number > team.number)
      .sort((a, b) => a.number - b.number)
      .map((item) => rostersByTeamId.get(item.id));
    return {
      men: rosters.flatMap((item) => item?.men ?? []),
      women: rosters.flatMap((item) => item?.women ?? []),
    };
  }, [allTeams, rostersByTeamId, team]);
  const everybody = useMemo(
    () =>
      new Map(
        [...own.men, ...own.women, ...lower.men, ...lower.women].map((p) => [p.id, p] as const),
      ),
    [lower, own],
  );

  // Who already played this season? They come first, the others on demand.
  const records = useMemo(
    () => buildPlayerRecordMap([...teamTies], team.id),
    [team.id, teamTies],
  );

  const [presentIds, setPresentIds] = useState<ReadonlySet<string>>(() => regulars(own));
  const [openLists, setOpenLists] = useState<readonly string[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [showLower, setShowLower] = useState(false);
  const [lineup, setLineup] = useState<LineupAssignment>(createEmptyLineupAssignment);
  const [targetId, setTargetId] = useState('');
  const [notice, setNotice] = useState<{ place: 'order' | 'share'; text: string } | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  const targets = useMemo(() => {
    const coming = teamTies.filter((t) => t.status === 'scheduled' || t.status === 'live');
    return [...(coming.length > 0 ? coming : teamTies)].sort((a, b) =>
      a.scheduledAt.localeCompare(b.scheduledAt),
    );
  }, [teamTies]);
  const target = targets.find((tie) => tie.id === targetId) ?? targets[0];
  const check = useMemo(() => validateLineup(lineup, team.number), [lineup, team.number]);

  if (own.men.length === 0 && own.women.length === 0) {
    return (
      <Empty title="Ohne Meldeliste kein Planer">
        Für {team.shortName} liegt keine Meldeliste vor. Der Planer braucht die Platzziffern
        aus dieser Liste.
      </Empty>
    );
  }

  const isYouth = team.category === 'jugend';
  const words = isYouth
    ? { men: 'Jungen', women: 'Mädchen' }
    : { men: 'Herren', women: 'Damen' };
  const visible = (list: RankedRosterEntry[]) =>
    showInactive ? list : list.filter((player) => player.aktiv);
  const hasInactive = [...everybody.values()].some((player) => !player.aktiv);
  const present = [...presentIds]
    .map((id) => everybody.get(id))
    .filter((player): player is RankedRosterEntry => player !== undefined)
    .sort((a, b) => a.vrlRank - b.vrlRank || a.teamNumber - b.teamNumber);
  const men = present.filter((player) => player.gender === 'M');
  const women = present.filter((player) => player.gender === 'F');
  const isEmpty = check.filledSlots === 0;

  const tell = (place: 'order' | 'share', text: string) => {
    setNotice({ place, text });
    window.setTimeout(
      () => setNotice((current) => (current?.text === text ? null : current)),
      5000,
    );
  };

  const togglePresent = (player: RankedRosterEntry) => {
    const next = new Set(presentIds);
    if (next.has(player.id)) {
      next.delete(player.id);
      setLineup((before) => without(before, player.id));
    } else {
      next.add(player.id);
    }
    setPresentIds(next);
  };

  const place = (code: StandardDisciplineCode, slot: number, playerId: string) => {
    const player = everybody.get(playerId) ?? null;
    setLineup((before) => ({
      ...before,
      [code]: before[code].map((entry, index) => (index === slot ? player : entry)),
    }));
  };

  const copy = async () => {
    const text = formatLineupForWhatsApp({
      teamName: team.shortName,
      opponentName: target?.opponentName,
      matchDateLabel: target && `${dayShort(target.scheduledAt)}, ${clock(target.scheduledAt)}`,
      assignment: lineup,
      validation: check,
    });
    try {
      await navigator.clipboard.writeText(text);
      tell('share', 'Aufstellung kopiert. Füge sie jetzt in WhatsApp ein.');
    } catch {
      window.prompt('Text für WhatsApp kopieren:', text);
    }
  };

  const apply = async () => {
    if (!target) return;
    setIsApplying(true);
    try {
      const base = createEmptyDisciplines().map(
        (empty) => target.disciplines.find((d) => d.code === empty.code) ?? empty,
      );
      await onApplyToTie({
        ...target,
        disciplines: applyAssignmentToDisciplines(base, lineup, target.isHome),
      });
      tell(
        'share',
        `Aufstellung steht im Spielbericht gegen ${target.opponentName}.${
          check.filledSlots < check.totalSlots ? ' Leere Plätze blieben dort unverändert.' : ''
        }`,
      );
    } finally {
      setIsApplying(false);
    }
  };

  const chips = (title: string, list: RankedRosterEntry[]) => {
    if (list.length === 0) return null;
    const likely = list.filter(
      (player, index) => index < 6 || presentIds.has(player.id) || records.has(player.name),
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
              aria-pressed={presentIds.has(player.id)}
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
          {chips(words.men, visible(own.men))}
          {chips(words.women, visible(own.women))}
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
          <Button kind="quiet" onClick={() => setPresentIds(regulars(own))}>
            Stammkräfte wählen
          </Button>
          <Button
            kind="quiet"
            onClick={() => {
              setPresentIds(new Set());
              setLineup(createEmptyLineupAssignment());
            }}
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
                              // The closed field shows only the name and the rank
                              player.id === chosen?.id
                                ? 0
                                : (check.usageCounts.get(player.id) ?? 0),
                              team,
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
              setLineup(autoSortLineup);
              tell('order', 'Herrendoppel und Herreneinzel stehen jetzt nach der Rangliste.');
            }}
          >
            Nach Rangliste sortieren
          </Button>
          <Button
            icon="swap"
            onClick={() => {
              setLineup(swapHerrendoppel);
              tell('order', '1. HD und 2. HD sind getauscht.');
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
          <Verdict check={check} isEmpty={isEmpty} />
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
                disabled={isApplying || (isCaptainUnlocked && (!target || isEmpty))}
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

/** The first active players of the ranking list. */
function regulars(squad: Squad): Set<string> {
  return new Set(
    [
      ...squad.men.filter((p) => p.aktiv).slice(0, NEEDED.men),
      ...squad.women.filter((p) => p.aktiv).slice(0, NEEDED.women),
    ].map((player) => player.id),
  );
}

function without(lineup: LineupAssignment, playerId: string): LineupAssignment {
  return Object.fromEntries(
    Object.entries(lineup).map(([code, slots]) => [
      code,
      slots.map((player) => (player?.id === playerId ? null : player)),
    ]),
  ) as LineupAssignment;
}

function slotName(code: StandardDisciplineCode, slot: number, slots: number): string {
  if (code === 'GD') return slot === 0 ? 'Herr' : 'Dame';
  return slots === 2 ? `Spieler ${slot + 1}` : 'Spieler/in';
}

function optionText(player: RankedRosterEntry, used: number, team: Team): string {
  return [
    `${player.name} (${player.rangCode})`,
    used > 0 ? `schon ${used}×` : null,
    player.aktiv ? null : 'inaktiv',
    player.teamNumber > team.number ? `aus Mannschaft ${player.teamNumber}` : null,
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
 * smaller sum must play the first doubles.
 */
function PairOrder({ order }: { order: HdComparison }) {
  const { status, hd1Sum, hd2Sum } = order;
  const sign = { incomplete: '', valid: '<', equal: '=', swapped_error: '>' }[status];
  const isStarted = [...order.hd1Players, ...order.hd2Players].some(Boolean);
  const spoken: Record<HdComparison['status'], ReactNode> = {
    incomplete: 'Das Herrendoppel mit der kleineren Summe der Platzziffern spielt 1. HD.',
    valid: 'Richtig: Das 1. HD hat die kleinere Summe.',
    equal: 'Beide Summen sind gleich. Die Reihenfolge ist frei.',
    swapped_error: 'Falsch: Das 2. HD hat die kleinere Summe und muss 1. HD spielen.',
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
function Verdict({ check, isEmpty }: { check: LineupValidationResult; isEmpty: boolean }) {
  const seats = `${check.filledSlots} von ${check.totalSlots} Plätzen besetzt`;
  if (isEmpty) {
    return <Note>Noch niemand eingetragen. Wähle oben zuerst die Herrendoppel.</Note>;
  }
  const isFull = check.filledSlots === check.totalSlots;
  return (
    <Note tone={check.isValid ? 'good' : 'bad'}>
      <p className="font-semibold">
        {check.isValid
          ? isFull
            ? 'Die Aufstellung ist regelkonform.'
            : 'Bisher ist alles regelkonform.'
          : `${count(check.errors.length, 'Fehler', 'Fehler')} in der Aufstellung`}
      </p>
      <p>{seats}</p>
      {check.issues.length > 0 && (
        <ul className="mt-2 list-disc space-y-1.5 pl-4">
          {check.issues.map((issue, index) => (
            <li key={`${issue.code}-${index}`}>{glueRank(issue.message)}</li>
          ))}
        </ul>
      )}
    </Note>
  );
}
