import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button, IconButton } from '../../design/Button';
import '../../design/captain.css';
import { SelectField } from '../../design/Field';
import { glueNumber } from '../../design/format';
import { Icon } from '../../design/Icon';
import { Note } from '../../design/States';
import {
  collectEnteredOpponentNames,
  countPlayerNominations,
} from '../../domain/guestLineup';
import { findDuplicatePlayers } from '../../domain/scoring';
import {
  DISCIPLINE_META,
  getDisciplineOrderForTie,
  type DisciplineCode,
  type DisciplineMatch,
  type RankedRosterEntry,
  type Team,
  type TeamRoster,
} from '../../types/domain';
import {
  applyAutoSortToDisciplines,
  describeLineupCheck,
  lowerTeamsOf,
  UNCHECKED_RULES_NOTE,
  validateDisciplineLineupFromNames,
} from '../../utils/lineupRules';
import { FullScreen } from './FullScreen';

interface LineupWizardModalProps {
  disciplines: DisciplineMatch[];
  homeTeamName: string;
  awayTeamName: string;
  opponentName: string;
  isHomeBvm: boolean;
  bvmTeam?: Team;
  allTeams: Team[];
  rostersByTeamId: Map<string, TeamRoster>;
  opponentSlotsFromGuest: Set<DisciplineCode>;
  /** Off after the end of a match: nobody can change its lineup any more. */
  checkRules?: boolean;
  /** Returns `false` when nothing was saved. Then the wizard stays open. */
  onSaveAll: (nextDisciplines: DisciplineMatch[]) => Promise<boolean | void>;
  onClose: () => void;
}

type WizardViewMode = 'step' | 'all';

interface SubRosterEntry extends RankedRosterEntry {
  teamShort: string;
}

const CUSTOM_SELECT_VALUE = '__custom__';

/** Compares two player lists slot by slot; missing slots count as empty. */
function hasSameNames(a: string[], b: string[]): boolean {
  return Array.from({ length: Math.max(a.length, b.length) }).every(
    (_, i) => (a[i] ?? '').trim() === (b[i] ?? '').trim(),
  );
}

function getRosterEntries(
  team: Team | undefined,
  rostersByTeamId: Map<string, TeamRoster>,
): { men: RankedRosterEntry[]; women: RankedRosterEntry[] } {
  if (!team) return { men: [], women: [] };
  const fromMap = rostersByTeamId.get(team.id);
  if (fromMap) return { men: fromMap.men, women: fromMap.women };
  return {
    men: team.roster
      .filter((p) => p.gender === 'm')
      .map((p, idx) => {
        const localRank = p.rank ?? idx + 1;
        return {
          id: p.id,
          teamNumber: team.number,
          vrlRank: localRank,
          rangCode: `${team.number}-${localRank}`,
          teamLocalRank: localRank,
          rank: localRank,
          gender: 'M' as const,
          name: `${p.firstName} ${p.lastName}`,
          firstName: p.firstName,
          lastName: p.lastName,
          aktiv: true,
          bemerkungen: '',
        };
      }),
    women: team.roster
      .filter((p) => p.gender === 'w')
      .map((p, idx) => {
        const localRank = p.rank ?? idx + 1;
        return {
          id: p.id,
          teamNumber: team.number,
          vrlRank: localRank,
          rangCode: `${team.number}-${localRank}`,
          teamLocalRank: localRank,
          rank: localRank,
          gender: 'F' as const,
          name: `${p.firstName} ${p.lastName}`,
          firstName: p.firstName,
          lastName: p.lastName,
          aktiv: true,
          bemerkungen: '',
        };
      }),
  };
}

export function LineupWizardModal({
  disciplines,
  homeTeamName,
  awayTeamName,
  opponentName,
  isHomeBvm,
  bvmTeam,
  allTeams,
  rostersByTeamId,
  opponentSlotsFromGuest,
  checkRules = true,
  onSaveAll,
  onClose,
}: LineupWizardModalProps) {
  const disciplineOrder = useMemo(
    () => getDisciplineOrderForTie(disciplines, bvmTeam?.scoringFormat),
    [disciplines, bvmTeam?.scoringFormat],
  );
  const isMiniFormat = disciplineOrder.length === 6;
  const oppDatalistId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const stepTitleRef = useRef<HTMLHeadingElement>(null);
  const customNameRef = useRef<HTMLInputElement>(null);

  const [viewMode, setViewMode] = useState<WizardViewMode>('step');
  const [stepIdx, setStepIdx] = useState(0);
  const [draft, setDraft] = useState<DisciplineMatch[]>(() =>
    disciplineOrder.map((code) => {
      const meta = DISCIPLINE_META[code];
      const existing = disciplines.find((d) => d.code === code);
      return {
        code,
        court: existing?.court,
        homePlayers: Array.from(
          { length: meta.playerSlots },
          (_, i) => existing?.homePlayers[i] ?? '',
        ),
        awayPlayers: Array.from(
          { length: meta.playerSlots },
          (_, i) => existing?.awayPlayers[i] ?? '',
        ),
        sets: existing?.sets.map((s) => ({ ...s })) ?? [],
        outcome: existing?.outcome ?? 'pending',
        note: existing?.note,
        updatedAt: existing?.updatedAt,
      };
    }),
  );
  const [initialDraft] = useState(draft);
  const [customBvmName, setCustomBvmName] = useState('');
  const [showNoPlaceHint, setShowNoPlaceHint] = useState(false);
  const [showSubs, setShowSubs] = useState(false);
  const [showCheck, setShowCheck] = useState(false);
  const [customAllSlots, setCustomAllSlots] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const isUnsaved =
    customBvmName.trim() !== '' ||
    draft.some(
      (d, idx) =>
        !hasSameNames(d.homePlayers, initialDraft[idx]!.homePlayers) ||
        !hasSameNames(d.awayPlayers, initialDraft[idx]!.awayPlayers),
    );

  const requestClose = () => {
    if (
      isUnsaved &&
      !window.confirm(
        'Die Aufstellung ist noch nicht gespeichert. Änderungen verwerfen?',
      )
    ) {
      return;
    }
    onClose();
  };

  // Each step starts at its top and announces its heading cleanly
  const shownStepRef = useRef(stepIdx);
  useEffect(() => {
    if (viewMode !== 'step' || shownStepRef.current === stepIdx) return;
    shownStepRef.current = stepIdx;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    stepTitleRef.current?.focus({ preventScroll: true });
  }, [stepIdx, viewMode]);

  const activeCode = disciplineOrder[stepIdx]!;
  const activeMeta = DISCIPLINE_META[activeCode];
  const activeDisc = draft[stepIdx]!;
  const bvmKey = isHomeBvm ? 'homePlayers' : 'awayPlayers';
  const oppKey = isHomeBvm ? 'awayPlayers' : 'homePlayers';
  const bvmTeamLabel = glueNumber(isHomeBvm ? homeTeamName : awayTeamName);
  const opponentLabel = glueNumber(opponentName);
  const bvmPlayers = activeDisc[bvmKey];
  const oppPlayers = activeDisc[oppKey];

  const nominationCounts = useMemo(
    () => countPlayerNominations(draft, isHomeBvm),
    [draft, isHomeBvm],
  );
  const enteredOpponentNames = useMemo(
    () => collectEnteredOpponentNames(draft, isHomeBvm),
    [draft, isHomeBvm],
  );

  const filledBvmCount = useMemo(
    () =>
      draft.filter((d) => d[bvmKey].every((s) => s.trim().length > 0)).length,
    [draft, bvmKey],
  );

  const primaryRoster = useMemo(
    () => getRosterEntries(bvmTeam, rostersByTeamId),
    [bvmTeam, rostersByTeamId],
  );

  const allOtherTeamSubs = useMemo<SubRosterEntry[]>(() => {
    if (!bvmTeam) return [];
    const seen = new Set<string>();
    const list: SubRosterEntry[] = [];
    for (const p of [...primaryRoster.men, ...primaryRoster.women]) {
      seen.add(`${p.firstName} ${p.lastName}`.toLowerCase());
    }
    for (const t of lowerTeamsOf(bvmTeam, allTeams)) {
      const r = getRosterEntries(t, rostersByTeamId);
      for (const p of [...r.men, ...r.women]) {
        const key = `${p.firstName} ${p.lastName}`.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({ ...p, teamShort: t.shortName });
      }
    }
    const extra = rostersByTeamId.get(bvmTeam.id)?.fromOtherTeams;
    if (extra) {
      for (const p of [...extra.men, ...extra.women]) {
        const key = `${p.firstName} ${p.lastName}`.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({ ...p, teamShort: `BVM ${p.teamNumber}` });
      }
    }
    return list;
  }, [bvmTeam, allTeams, rostersByTeamId, primaryRoster]);

  const lowerTeamSubs = useMemo(
    () =>
      allOtherTeamSubs.filter((p) =>
        activeMeta.allowedGenders.includes(p.gender.toLowerCase() as 'm' | 'w'),
      ),
    [allOtherTeamSubs, activeMeta.allowedGenders],
  );

  const ruleCheck = useMemo(() => {
    if (!bvmTeam || !checkRules) return null;
    const validation = validateDisciplineLineupFromNames(
      draft,
      isHomeBvm,
      bvmTeam.number,
      bvmTeam.id,
      rostersByTeamId,
      allTeams,
    );
    const { tone, title } = describeLineupCheck(validation);
    if (tone === 'empty') return null;
    // Preserve live scores/outcomes from another phone while sorting
    const current = draft.map((d) => {
      const latest = disciplines.find((o) => o.code === d.code);
      return latest ? { ...d, sets: latest.sets, outcome: latest.outcome } : d;
    });
    const sorted = applyAutoSortToDisciplines(
      current,
      isHomeBvm,
      bvmTeam.id,
      rostersByTeamId,
      allTeams,
    );
    const errorCodes = new Set(
      validation.errors.flatMap((issue) => issue.disciplines),
    );
    return {
      tone,
      title,
      issues: validation.issues,
      errors: validation.errors,
      errorCodes,
      sortedDraft: sorted === current ? null : sorted,
    };
  }, [
    draft,
    disciplines,
    isHomeBvm,
    bvmTeam,
    checkRules,
    rostersByTeamId,
    allTeams,
  ]);

  const updateDiscByIndex = (
    discIdx: number,
    updater: (d: DisciplineMatch) => DisciplineMatch,
  ) => {
    setDraft((prev) => prev.map((d, i) => (i === discIdx ? updater(d) : d)));
  };

  const updateActiveDisc = (updater: (d: DisciplineMatch) => DisciplineMatch) => {
    updateDiscByIndex(stepIdx, updater);
  };

  const toggleBvmPlayer = (fullName: string) => {
    updateActiveDisc((d) => {
      const next = [...d[bvmKey]];
      const existingIdx = next.findIndex((p) => p === fullName);
      if (existingIdx !== -1) {
        next[existingIdx] = '';
      } else {
        const emptyIdx = next.findIndex((p) => !p.trim());
        if (emptyIdx !== -1) {
          next[emptyIdx] = fullName;
        } else {
          next[next.length - 1] = fullName;
        }
      }
      return { ...d, [bvmKey]: next };
    });
  };

  const setBvmSlotAt = (discIdx: number, slotIdx: number, value: string) => {
    updateDiscByIndex(discIdx, (d) => {
      const next = [...d[bvmKey]];
      next[slotIdx] = value;
      return { ...d, [bvmKey]: next };
    });
  };

  const setOppSlotAt = (discIdx: number, slotIdx: number, value: string) => {
    updateDiscByIndex(discIdx, (d) => {
      const next = [...d[oppKey]];
      next[slotIdx] = value;
      return { ...d, [oppKey]: next };
    });
  };

  const tapOpponentReuseChip = (name: string) => {
    updateActiveDisc((d) => {
      const next = [...d[oppKey]];
      if (next.includes(name)) return d;
      const emptyIdx = next.findIndex((p) => !p.trim());
      if (emptyIdx !== -1) next[emptyIdx] = name;
      else next[next.length - 1] = name;
      return { ...d, [oppKey]: next };
    });
  };

  const typeCustomBvmName = (name: string) => {
    setCustomBvmName(name);
    setShowNoPlaceHint(false);
  };

  const handleAddCustomBvm = () => {
    const name = customBvmName.trim();
    if (!name) return;
    if (!bvmPlayers.includes(name)) toggleBvmPlayer(name);
    typeCustomBvmName('');
  };

  /**
   * Puts a typed name into a free slot so nobody loses it if they skip
   * "Übernehmen". Returns null with a hint when both slots are already taken.
   */
  const takeTypedName = (): DisciplineMatch[] | null => {
    const name = customBvmName.trim();
    let next = draft;
    if (name && !bvmPlayers.includes(name)) {
      const freeIdx = bvmPlayers.findIndex((p) => !p.trim());
      if (freeIdx === -1) {
        setShowNoPlaceHint(true);
        customNameRef.current?.focus();
        return null;
      }
      next = draft.map((d, i) =>
        i === stepIdx
          ? {
              ...d,
              [bvmKey]: d[bvmKey].map((p, j) => (j === freeIdx ? name : p)),
            }
          : d,
      );
      setDraft(next);
    }
    typeCustomBvmName('');
    return next;
  };

  const goToStep = (nextIdx: number) => {
    if (takeTypedName()) {
      setStepIdx(nextIdx);
      setViewMode('step');
    }
  };

  const switchViewMode = (nextMode: WizardViewMode) => {
    if (nextMode === viewMode) return;
    if (viewMode === 'step' && !takeTypedName()) return;
    setViewMode(nextMode);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  };

  const handleSave = async () => {
    const complete = viewMode === 'step' ? takeTypedName() : draft;
    if (!complete) return;
    setSaving(true);
    const nowIso = new Date().toISOString();
    // Save names only so live scores from another device stay untouched
    const stamped = complete.map((d, idx) => {
      const latest = disciplines.find((o) => o.code === d.code) ?? d;
      const initial = initialDraft[idx]!;
      const homePlayers = hasSameNames(d.homePlayers, initial.homePlayers)
        ? latest.homePlayers
        : d.homePlayers;
      const awayPlayers = hasSameNames(d.awayPlayers, initial.awayPlayers)
        ? latest.awayPlayers
        : d.awayPlayers;
      const changed =
        !hasSameNames(homePlayers, latest.homePlayers) ||
        !hasSameNames(awayPlayers, latest.awayPlayers);
      return changed
        ? { ...latest, homePlayers, awayPlayers, updatedAt: nowIso }
        : latest;
    });
    try {
      if ((await onSaveAll(stamped)) !== false) onClose();
    } finally {
      setSaving(false);
    }
  };

  const renderRosterButtons = (entries: RankedRosterEntry[]) => (
    <div className="bw-wiz-roster">
      {entries.map((p) => {
        const fullName = `${p.firstName} ${p.lastName}`;
        const selected = bvmPlayers.includes(fullName);
        const count = nominationCounts.get(fullName) ?? 0;

        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={selected}
            onClick={() => toggleBvmPlayer(fullName)}
            className="bw-wiz-player"
          >
            <span className="bw-wiz-player-main">
              <span className="bw-wiz-player-rank">{p.rank}.</span>
              <span className="bw-wiz-player-name">{fullName}</span>
            </span>
            <span className="bw-wiz-player-tags">
              <span className="bw-wiz-tag">{p.rangCode}</span>
              {count > 0 && (
                <span className={`bw-wiz-tag ${count > 2 ? 'is-over' : ''}`}>
                  {count}×
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );

  const activeErrors = ruleCheck
    ? ruleCheck.errors.filter((issue) => issue.disciplines.includes(activeCode))
    : [];
  const activeOppDups = findDuplicatePlayers(oppPlayers);

  return (
    <FullScreen
      title="Aufstellung"
      subtitle={`${filledBvmCount} von ${disciplineOrder.length} besetzt`}
      closeLabel="Aufstellungs-Assistent schließen"
      hasHeaderRule={viewMode === 'all'}
      onClose={requestClose}
      aside={
        <div className="bw-wiz-mode" role="group" aria-label="Ansicht">
          <button
            type="button"
            aria-pressed={viewMode === 'step'}
            onClick={() => switchViewMode('step')}
            className="bw-wiz-mode-btn"
          >
            Einzeln
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'all'}
            onClick={() => switchViewMode('all')}
            className="bw-wiz-mode-btn"
          >
            Liste
          </button>
        </div>
      }
    >
      {/* Step strip along the net cord (Einzeln mode) */}
      {viewMode === 'step' && (
        <div className="bw-wiz-steps" role="navigation" aria-label="Disziplinen">
          {disciplineOrder.map((code, idx) => {
            const disc = draft[idx]!;
            const done = disc[bvmKey].every((p) => p.trim().length > 0);
            const hasErr = ruleCheck?.errorCodes.has(code) ?? false;
            const active = idx === stepIdx;
            return (
              <button
                key={code}
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => goToStep(idx)}
                className={`bw-wiz-step ${done ? 'is-done' : ''} ${hasErr ? 'has-issue' : ''}`}
              >
                {(done || hasErr) && (
                  <span className="bw-wiz-step-dot" aria-hidden="true" />
                )}
                <span>{DISCIPLINE_META[code].shortLabel}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Scrollable Body */}
      <div ref={bodyRef} className="bw-full-body space-y-5">
        {/* Rule Check Summary Badge & Expandable Panel */}
        {ruleCheck && (
          <div>
            <button
              type="button"
              aria-expanded={showCheck}
              onClick={() => {
                setShowCheck((prev) => !prev);
                if (bodyRef.current) bodyRef.current.scrollTop = 0;
              }}
              className={`bw-wiz-check-btn ${ruleCheck.tone === 'error' ? 'is-error' : ''}`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Icon
                  name={ruleCheck.tone === 'ok' ? 'check' : 'warning'}
                  size={18}
                />
                <span className="bw-cap-wrap">{ruleCheck.title}</span>
              </span>
              <Icon
                name="down"
                size={18}
                className={showCheck ? 'rotate-180' : undefined}
              />
            </button>

            {showCheck && (
              <div className="bw-wiz-check-panel">
                {ruleCheck.issues.length > 0 && (
                  <ul className="bw-wiz-issue-list bw-cap-wrap">
                    {ruleCheck.issues.map((issue, idx) => (
                      <li key={`${issue.code}-${idx}`}>{issue.message}</li>
                    ))}
                  </ul>
                )}
                <p className="bw-small">{UNCHECKED_RULES_NOTE}</p>
                {ruleCheck.sortedDraft && (
                  <div>
                    <Button
                      kind="main"
                      icon="sort"
                      onClick={() => setDraft(ruleCheck.sortedDraft!)}
                    >
                      Auto-Sortieren
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {viewMode === 'step' ? (
          <>
            <div>
              <div className="bw-wiz-step-head">
                <span className="bw-wiz-code-tag">{activeMeta.shortLabel}</span>
                <h3
                  ref={stepTitleRef}
                  tabIndex={-1}
                  className="bw-title outline-none"
                >
                  {activeMeta.fullLabel}
                </h3>
              </div>
              <p className="bw-small mt-1">
                {activeMeta.playerSlots === 2
                  ? `2 Spieler/innen für ${bvmTeamLabel} antippen.`
                  : `1 Spieler/in für ${bvmTeamLabel} antippen.`}
              </p>
            </div>

            {/* Immediate inline rule notice when the active discipline has a rule error */}
            {activeErrors.length > 0 && !showCheck && (
              <div role="alert">
                <Note tone="bad">
                  <div className="space-y-2">
                    <ul className="bw-wiz-issue-list bw-cap-wrap">
                      {activeErrors.map((issue, idx) => (
                        <li key={`${issue.code}-${idx}`}>{issue.message}</li>
                      ))}
                    </ul>
                    {ruleCheck?.sortedDraft && (
                      <Button
                        kind="main"
                        icon="sort"
                        onClick={() => setDraft(ruleCheck.sortedDraft!)}
                      >
                        Auto-Sortieren
                      </Button>
                    )}
                  </div>
                </Note>
              </div>
            )}

            {/* Selected BVM Slots */}
            <div
              className={`bw-wiz-slots ${activeMeta.playerSlots === 2 ? 'is-doubles' : ''}`}
            >
              {bvmPlayers.map((val, idx) => (
                <div
                  key={`slot-${idx}`}
                  className={`bw-wiz-slot ${val.trim() ? 'is-filled' : ''}`}
                >
                  <div className="min-w-0">
                    <div className="bw-wiz-slot-label bw-cap-name">
                      {bvmTeamLabel}, Platz {idx + 1}
                    </div>
                    <div className="bw-wiz-slot-name">
                      {val.trim() || 'Noch nicht gewählt'}
                    </div>
                  </div>
                  {val.trim() && (
                    <IconButton
                      icon="close"
                      label={`Spieler ${idx + 1} entfernen`}
                      onClick={() => setBvmSlotAt(stepIdx, idx, '')}
                    />
                  )}
                </div>
              ))}
            </div>

            {/* BVM Roster Tap List */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  Meldeliste {bvmTeam?.shortName ?? 'BVM'}
                </p>
                {lowerTeamSubs.length > 0 && (
                  <Button
                    kind="quiet"
                    onClick={() => setShowSubs((prev) => !prev)}
                  >
                    {showSubs
                      ? 'Ersatz ausblenden'
                      : `Andere Teams (+${lowerTeamSubs.length})`}
                  </Button>
                )}
              </div>

              {activeCode === 'GD' || isMiniFormat ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="bw-small">
                      {isMiniFormat ? 'Jungen / Herren' : 'Herren'}
                    </p>
                    {renderRosterButtons(primaryRoster.men)}
                  </div>
                  <div className="space-y-2">
                    <p className="bw-small">
                      {isMiniFormat ? 'Mädchen / Damen' : 'Damen'}
                    </p>
                    {renderRosterButtons(primaryRoster.women)}
                  </div>
                </div>
              ) : activeMeta.allowedGenders.includes('m') ? (
                renderRosterButtons(primaryRoster.men)
              ) : (
                renderRosterButtons(primaryRoster.women)
              )}

              {showSubs && lowerTeamSubs.length > 0 && (
                <div className="space-y-2 pt-2">
                  <p className="bw-small">Spieler aus anderen BVM-Teams</p>
                  <div className="bw-wiz-subs">
                    {lowerTeamSubs.map((p) => {
                      const fullName = `${p.firstName} ${p.lastName}`;
                      const selected = bvmPlayers.includes(fullName);
                      return (
                        <button
                          key={`${p.teamShort}-${p.id}`}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleBvmPlayer(fullName)}
                          className="bw-wiz-sub-chip"
                        >
                          <span className="bw-wiz-player-rank">
                            {p.teamShort}
                          </span>
                          <span>{fullName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Custom BVM Name Input */}
              <div className="space-y-2 pt-1">
                <div className="bw-wiz-custom-row">
                  <input
                    ref={customNameRef}
                    type="text"
                    aria-label="Anderen BVM-Spielernamen eingeben"
                    value={customBvmName}
                    onChange={(event) => typeCustomBvmName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        handleAddCustomBvm();
                      }
                    }}
                    placeholder="Anderen Namen eintippen …"
                    className="bw-input"
                  />
                  <Button onClick={handleAddCustomBvm}>Übernehmen</Button>
                </div>
                {showNoPlaceHint && (
                  <div role="alert">
                    <Note tone="bad">
                      <span className="bw-cap-wrap">
                        „{customBvmName.trim()}“ ist noch nicht eingetragen,
                        weil kein Platz frei ist. „Übernehmen“ ersetzt{' '}
                        {bvmPlayers.at(-1)}.
                      </span>
                    </Note>
                  </div>
                )}
              </div>
            </div>

            {/* Opponent Section */}
            <div className="bw-sc-section">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold bw-cap-name">
                  Gegner ({opponentLabel})
                </p>
                {opponentSlotsFromGuest.has(activeCode) && (
                  <span className="bw-cap-pill is-good">
                    Vom Gegner eingetragen
                  </span>
                )}
              </div>

              <div
                className={`bw-wiz-slots ${activeMeta.playerSlots === 2 ? 'is-doubles' : ''}`}
              >
                {oppPlayers.map((val, idx) => (
                  <input
                    key={`opp-${activeCode}-${idx}`}
                    type="text"
                    aria-label={`Gegner Spieler ${idx + 1}`}
                    value={val}
                    onChange={(event) =>
                      setOppSlotAt(stepIdx, idx, event.target.value)
                    }
                    placeholder={`Gegner Spieler/in ${idx + 1}`}
                    className="bw-input"
                  />
                ))}
              </div>

              {activeOppDups.length > 0 && (
                <Note tone="warning">
                  Doppelter Eintrag beim Gegner: {activeOppDups.join(', ')}.
                </Note>
              )}

              {enteredOpponentNames.length > 0 && (
                <div className="space-y-2">
                  <p className="bw-small">
                    Bereits eingegebene Gegner-Namen (antippen):
                  </p>
                  <div className="bw-wiz-subs">
                    {enteredOpponentNames.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => tapOpponentReuseChip(name)}
                        className="bw-wiz-sub-chip"
                      >
                        + {name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* All disciplines on one page */
          <div className="bw-wiz-all">
            {enteredOpponentNames.length > 0 && (
              <datalist id={oppDatalistId}>
                {enteredOpponentNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            )}

            {disciplineOrder.map((code, discIdx) => {
              const meta = DISCIPLINE_META[code];
              const disc = draft[discIdx]!;
              const ownSlots = disc[bvmKey];
              const oppSlots = disc[oppKey];
              const ownEligible = [
                ...(meta.allowedGenders.includes('m') ? primaryRoster.men : []),
                ...(meta.allowedGenders.includes('w') ? primaryRoster.women : []),
              ];
              const subEligible = allOtherTeamSubs.filter((p) =>
                meta.allowedGenders.includes(p.gender.toLowerCase() as 'm' | 'w'),
              );
              const knownNames = new Set([
                ...ownEligible.map((p) => `${p.firstName} ${p.lastName}`),
                ...subEligible.map((p) => `${p.firstName} ${p.lastName}`),
              ]);
              const discIssues =
                ruleCheck?.errors.filter((issue) =>
                  issue.disciplines.includes(code),
                ) ?? [];
              const oppDups = findDuplicatePlayers(oppSlots);

              return (
                <section
                  key={code}
                  className="bw-wiz-all-row"
                  aria-label={meta.fullLabel}
                >
                  <div className="bw-wiz-all-head">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <h3 className="bw-lead">{meta.shortLabel}</h3>
                      <span className="bw-small">{meta.fullLabel}</span>
                    </div>
                    <Button
                      kind="quiet"
                      onClick={() => goToStep(discIdx)}
                    >
                      Einzeln tippen
                    </Button>
                  </div>

                  {discIssues.length > 0 && (
                    <Note tone="bad">
                      <ul className="bw-wiz-issue-list bw-cap-wrap">
                        {discIssues.map((issue, i) => (
                          <li key={`${issue.code}-${i}`}>{issue.message}</li>
                        ))}
                      </ul>
                    </Note>
                  )}

                  <div className="bw-wiz-all-sides">
                    <div className="bw-wiz-all-side">
                      <span className="bw-small font-semibold bw-cap-name">
                        {bvmTeamLabel}
                      </span>
                      {ownSlots.map((val, slotIdx) => {
                        const slotKey = `${code}-${slotIdx}`;
                        const trimmed = val.trim();
                        const isCustom =
                          Boolean(customAllSlots[slotKey]) ||
                          (trimmed !== '' && !knownNames.has(trimmed));

                        if (isCustom) {
                          return (
                            <div key={slotKey} className="bw-wiz-custom-row">
                              <input
                                type="text"
                                aria-label={`${meta.shortLabel} ${bvmTeamLabel} Spieler ${slotIdx + 1}`}
                                value={val}
                                onChange={(event) =>
                                  setBvmSlotAt(discIdx, slotIdx, event.target.value)
                                }
                                placeholder="Name eintippen …"
                                className="bw-input"
                              />
                              <Button
                                onClick={() => {
                                  setCustomAllSlots((prev) => ({
                                    ...prev,
                                    [slotKey]: false,
                                  }));
                                  if (!knownNames.has(val.trim())) {
                                    setBvmSlotAt(discIdx, slotIdx, '');
                                  }
                                }}
                              >
                                Liste
                              </Button>
                            </div>
                          );
                        }

                        return (
                          <SelectField
                            key={slotKey}
                            label={`${meta.shortLabel} ${bvmTeamLabel} Spieler ${slotIdx + 1}`}
                            isLabelHidden
                            value={trimmed}
                            onChange={(event) => {
                              const nextVal = event.target.value;
                              if (nextVal === CUSTOM_SELECT_VALUE) {
                                setCustomAllSlots((prev) => ({
                                  ...prev,
                                  [slotKey]: true,
                                }));
                                setBvmSlotAt(discIdx, slotIdx, '');
                              } else {
                                setBvmSlotAt(discIdx, slotIdx, nextVal);
                              }
                            }}
                          >
                            <option value="">
                              {meta.playerSlots === 2
                                ? `Spieler/in ${slotIdx + 1} wählen …`
                                : 'Spieler/in wählen …'}
                            </option>
                            {ownEligible.length > 0 && (
                              <optgroup label={`Meldeliste ${bvmTeam?.shortName ?? 'BVM'}`}>
                                {ownEligible.map((p) => {
                                  const full = `${p.firstName} ${p.lastName}`;
                                  const cnt = nominationCounts.get(full) ?? 0;
                                  return (
                                    <option key={p.id} value={full}>
                                      {p.rank}. {full} ({p.rangCode}
                                      {cnt > 0 ? `, ${cnt}×` : ''})
                                    </option>
                                  );
                                })}
                              </optgroup>
                            )}
                            {subEligible.length > 0 && (
                              <optgroup label="Andere BVM-Teams">
                                {subEligible.map((p) => {
                                  const full = `${p.firstName} ${p.lastName}`;
                                  const cnt = nominationCounts.get(full) ?? 0;
                                  return (
                                    <option key={`${p.teamShort}-${p.id}`} value={full}>
                                      {p.teamShort}: {full}
                                      {cnt > 0 ? ` (${cnt}×)` : ''}
                                    </option>
                                  );
                                })}
                              </optgroup>
                            )}
                            <option value={CUSTOM_SELECT_VALUE}>
                              Anderen Namen eintippen …
                            </option>
                          </SelectField>
                        );
                      })}
                    </div>

                    <div className="bw-wiz-all-side">
                      <span className="bw-small font-semibold bw-cap-name">
                        {opponentLabel}
                        {opponentSlotsFromGuest.has(code) ? ' (vom Gegner)' : ''}
                      </span>
                      {oppSlots.map((val, slotIdx) => (
                        <input
                          key={`all-opp-${code}-${slotIdx}`}
                          type="text"
                          list={oppDatalistId}
                          aria-label={`${meta.shortLabel} Gegner Spieler ${slotIdx + 1}`}
                          value={val}
                          onChange={(event) =>
                            setOppSlotAt(discIdx, slotIdx, event.target.value)
                          }
                          placeholder={`Gegner Spieler/in ${slotIdx + 1}`}
                          className="bw-input"
                        />
                      ))}
                      {oppDups.length > 0 && (
                        <Note tone="warning">
                          Doppelter Eintrag: {oppDups.join(', ')}.
                        </Note>
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Sticky Footer */}
      <div className="bw-full-foot">
        {viewMode === 'step' ? (
          <div className="bw-wiz-foot-nav">
            <Button
              icon="left"
              disabled={stepIdx === 0}
              className="bw-wiz-foot-btn"
              onClick={() => goToStep(stepIdx - 1)}
            >
              Zurück
            </Button>
            {stepIdx < disciplineOrder.length - 1 && (
              <Button
                icon="right"
                className="bw-wiz-foot-btn"
                onClick={() => goToStep(stepIdx + 1)}
              >
                Weiter
              </Button>
            )}
          </div>
        ) : (
          <span className="bw-small">
            {filledBvmCount} von {disciplineOrder.length} besetzt
          </span>
        )}

        <Button
          kind="main"
          icon="check"
          disabled={saving}
          aria-label="Aufstellung speichern"
          className="bw-wiz-foot-btn"
          onClick={() => void handleSave()}
        >
          {saving ? 'Speichert …' : 'Speichern'}
        </Button>
      </div>
    </FullScreen>
  );
}
