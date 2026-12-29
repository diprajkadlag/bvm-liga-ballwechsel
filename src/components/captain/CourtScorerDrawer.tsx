import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, IconButton } from '../../design/Button';
import '../../design/captain.css';
import { TabLine } from '../../design/Choice';
import { SelectField } from '../../design/Field';
import { glueNumber } from '../../design/format';
import { Icon } from '../../design/Icon';
import { Note } from '../../design/States';
import { MAX_NOTE_LENGTH } from '../../domain/schemas';
import {
  canIncrementScore,
  findDuplicatePlayers,
  getSetWinner,
  getWinnerFromSets,
  isThirdSetAllowed,
  validateDisciplineSets,
} from '../../domain/scoring';
import {
  DISCIPLINE_META,
  type DisciplineMatch,
  type DisciplineOutcome,
  type SetScore,
  type Team,
  type TeamRoster,
} from '../../types/domain';
import { lowerTeamsOf } from '../../utils/lineupRules';
import { CaptainIcon } from './CaptainIcon';
import { FullScreen } from './FullScreen';
import {
  describeMoment,
  lastPoint,
  matchingLog,
  readMemory,
  serverOf,
  serviceCourt,
  threeSets,
  withoutPoint,
  withPoint,
  writeMemory,
  type PointLog,
  type ScoreSide,
} from './rally';
import { ScorerCourt } from './ScorerCourt';
import { buzz, useAwakeScreen } from './useAwakeScreen';
import { useDisciplineDraft } from './useDisciplineDraft';

interface CourtScorerDrawerProps {
  discipline: DisciplineMatch;
  homeTeamName: string;
  awayTeamName: string;
  isHomeBvm: boolean;
  bvmTeam?: Team;
  allTeams?: Team[];
  rostersByTeamId?: Map<string, TeamRoster>;
  /** The final result comes from turnier.de. The scorer asks once before changing it. */
  isOfficialResult?: boolean;
  /** Returns a short text when the entry was not saved or not sent yet. */
  onSave: (next: DisciplineMatch) => Promise<string | void>;
  onClose: () => void;
}

type ScorerTab = 'live' | 'direct' | 'lineup';

interface PointSnapshot {
  sets: SetScore[];
  outcome: DisciplineOutcome;
  log: PointLog;
  setIndex: number;
}

const MAX_HISTORY = 60;
const NOTE_HINT_FROM = 250;

const WALKOVER_LABEL: Partial<Record<DisciplineOutcome, string>> = {
  home_walkover_win: 'kampflos für Heim',
  away_walkover_win: 'kampflos für Gast',
  double_walkover: 'beidseitig kampflos',
};

function trimEmptyTrailingSets(sets: SetScore[]): SetScore[] {
  const copy = sets.map((s) => ({ home: s.home, away: s.away }));
  while (
    copy.length > 0 &&
    copy[copy.length - 1]!.home === 0 &&
    copy[copy.length - 1]!.away === 0
  ) {
    copy.pop();
  }
  return copy;
}

function initialActiveSet(sets: readonly SetScore[]): number {
  if (sets.length === 0) return 0;
  const idx = sets.length - 1;
  if (
    idx < 2 &&
    sets[idx] &&
    getSetWinner(sets[idx]!) !== null &&
    getWinnerFromSets([...sets]) === null
  ) {
    return idx + 1;
  }
  return Math.min(idx, 2);
}

function FitScoreNumber({
  score,
  maxDigits,
  isLeading,
  popKey,
}: {
  score: number;
  maxDigits: number;
  isLeading: boolean;
  popKey?: string;
}) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const probeText = maxDigits >= 2 ? '88' : '8';

  useLayoutEffect(() => {
    const box = boxRef.current;
    const probe = probeRef.current;
    if (!box || !probe) return undefined;

    const measure = () => {
      box.style.setProperty('--sc-fit', '1');
      const availW = box.clientWidth - 16; // 8 px of air on both sides
      const availH = box.clientHeight - 2;
      const rect = probe.getBoundingClientRect();
      const fitW = availW > 0 && rect.width > availW ? availW / rect.width : 1;
      const fitH = availH > 0 && rect.height > availH ? availH / rect.height : 1;
      const fit = Math.min(1, fitW, fitH);
      if (fit < 1) {
        box.style.setProperty('--sc-fit', fit.toFixed(4));
      }
    };

    measure();
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(box);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro?.disconnect();
  }, [probeText]);

  return (
    <span
      ref={boxRef}
      key={popKey}
      className={`bw-sc-pad-num ${isLeading ? 'is-leading' : ''} ${popKey ? 'is-pop' : ''}`}
    >
      <span ref={probeRef} className="bw-sc-pad-probe" aria-hidden="true">
        {probeText}
      </span>
      <span>{score}</span>
    </span>
  );
}

export function CourtScorerDrawer({
  discipline,
  homeTeamName,
  awayTeamName,
  isHomeBvm,
  bvmTeam,
  allTeams = [],
  rostersByTeamId,
  isOfficialResult = false,
  onSave,
  onClose,
}: CourtScorerDrawerProps) {
  useAwakeScreen(true);

  const meta = DISCIPLINE_META[discipline.code];
  const panelId = useId();
  const [tab, setTab] = useState<ScorerTab>('live');
  const [rosterFilter, setRosterFilter] = useState('');
  const [showSubs, setShowSubs] = useState(false);
  const [rangeWarning, setRangeWarning] = useState<string | null>(null);
  const [activeSetIdx, setActiveSetIdx] = useState<number>(() =>
    initialActiveSet(discipline.sets),
  );

  // Set 3 returns if sets 1 & 2 were 2:0 only momentarily while typing direct scores
  const removedThirdSetRef = useRef<SetScore | null>(null);

  const {
    draft,
    draftRef,
    change,
    openSaves,
    saveCount,
    saveProblem,
    remoteSyncNotice,
    hasUnsavedChanges,
  } = useDisciplineDraft(discipline, onSave, isOfficialResult);

  // Per-session point-by-point memory (undo, set course, service, swapped ends)
  const memoryKey = `${bvmTeam?.id ?? 'tie'}:${homeTeamName}:${awayTeamName}:${discipline.code}`;
  const [memory, setMemory] = useState(() => readMemory(memoryKey));
  const memoryRef = useRef(memory);
  memoryRef.current = memory;

  useEffect(() => {
    writeMemory(memoryKey, memory);
  }, [memory, memoryKey]);

  const [history, setHistory] = useState<PointSnapshot[]>([]);
  const [flightEvent, setFlightEvent] = useState<{
    side: ScoreSide;
    count: number;
  } | null>(null);
  const [poppedSide, setPoppedSide] = useState<{
    side: ScoreSide;
    count: number;
  } | null>(null);

  const requestClose = () => {
    if (
      hasUnsavedChanges() &&
      !window.confirm(
        'Das Satzergebnis ist nicht gültig und deshalb nicht gespeichert. Trotzdem schließen?',
      )
    ) {
      return;
    }
    onClose();
  };

  const paddedSets = threeSets(draft.sets);
  const currentSet = paddedSets[activeSetIdx] ?? { home: 0, away: 0 };
  const thirdAllowed = isThirdSetAllowed(paddedSets.slice(0, 2));
  const currentSetWinner = getSetWinner(currentSet);
  const matchWinner = getWinnerFromSets(draft.sets);
  const validation = validateDisciplineSets(draft.sets, draft.outcome);
  const problem = validation.valid ? saveProblem : 'Noch nicht gespeichert';

  const isSpecialWalkover =
    draft.outcome === 'home_walkover_win' ||
    draft.outcome === 'away_walkover_win' ||
    draft.outcome === 'double_walkover';

  const syncedLog = useMemo(
    () => matchingLog(memory.log, draft.sets),
    [memory.log, draft.sets],
  );
  const activeSetPoints = syncedLog[activeSetIdx] ?? [];
  const server = serverOf(syncedLog, draft.sets, activeSetIdx);

  const leftSide: ScoreSide = memory.isTurned ? 'away' : 'home';
  const rightSide: ScoreSide = memory.isTurned ? 'home' : 'away';

  const shortTeamName = (side: ScoreSide): string => {
    if ((side === 'home') === isHomeBvm && bvmTeam) {
      return glueNumber(bvmTeam.shortName);
    }
    return glueNumber(side === 'home' ? homeTeamName : awayTeamName);
  };

  const moment = describeMoment(draft.sets, activeSetIdx, syncedLog, shortTeamName);

  const fallbackUndo = lastPoint(syncedLog, draft.sets, activeSetIdx);
  const canUndo = history.length > 0 || fallbackUndo !== null;

  const noteLength = draft.note?.length ?? 0;
  const noteHint =
    noteLength >= MAX_NOTE_LENGTH
      ? `Höchstens ${MAX_NOTE_LENGTH} Zeichen.`
      : noteLength >= NOTE_HINT_FROM
        ? `Noch ${MAX_NOTE_LENGTH - noteLength} Zeichen möglich.`
        : null;

  const bvmPlayers = isHomeBvm ? draft.homePlayers : draft.awayPlayers;
  const dupWarningHome = findDuplicatePlayers(draft.homePlayers);
  const dupWarningAway = findDuplicatePlayers(draft.awayPlayers);

  // Screen reader announcement for the counter
  const spokenScore =
    tab === 'live'
      ? [
          `Satz ${activeSetIdx + 1}: ${currentSet.home} zu ${currentSet.away}.`,
          currentSetWinner && `Satz ${activeSetIdx + 1} ist zu Ende.`,
          matchWinner &&
            `Sieg für ${matchWinner === 'home' ? homeTeamName : awayTeamName}.`,
          moment.isChangeEnds && moment.text,
        ]
          .filter(Boolean)
          .join(' ')
      : '';

  const applySetPointChange = (
    setIndex: number,
    side: ScoreSide,
    nextVal: number,
  ): boolean => {
    const latest = draftRef.current;
    if (!Number.isFinite(nextVal) || nextVal < 0 || nextVal > 30) {
      setRangeWarning('Punkte müssen zwischen 0 und 30 liegen.');
      return false;
    }
    setRangeWarning(null);
    const nextSets = threeSets(latest.sets);
    nextSets[setIndex] = {
      ...nextSets[setIndex]!,
      [side]: Math.trunc(nextVal),
    };

    const winnerSet1 = getSetWinner(nextSets[0]!);
    const winnerSet2 = getSetWinner(nextSets[1]!);
    const canPlayThirdSet = isThirdSetAllowed(nextSets.slice(0, 2));
    const isThirdSetEmpty = nextSets[2]!.home === 0 && nextSets[2]!.away === 0;
    let removedThirdSet = removedThirdSetRef.current;

    if (winnerSet1 !== null && winnerSet1 === winnerSet2) {
      if (!isThirdSetEmpty) removedThirdSet = nextSets[2]!;
      nextSets[2] = { home: 0, away: 0 };
    } else if (canPlayThirdSet && removedThirdSet) {
      if (isThirdSetEmpty) nextSets[2] = removedThirdSet;
      removedThirdSet = null;
    }

    const trimmed = trimEmptyTrailingSets(nextSets);
    const derivedWinner = getWinnerFromSets(trimmed);
    const nextOutcome: DisciplineOutcome =
      latest.outcome === 'home_retired' || latest.outcome === 'away_retired'
        ? latest.outcome
        : derivedWinner !== null
          ? 'completed'
          : trimmed.length > 0
            ? 'live'
            : 'pending';

    if (!change({ ...latest, sets: trimmed, outcome: nextOutcome })) {
      return false;
    }
    removedThirdSetRef.current = removedThirdSet;
    if (!canPlayThirdSet) setActiveSetIdx((prev) => Math.min(prev, 1));
    return true;
  };

  const handleDirectInput = (setIndex: number, side: ScoreSide, raw: string) => {
    const val = raw.trim() === '' ? 0 : Number(raw);
    if (applySetPointChange(setIndex, side, val)) {
      setHistory([]);
    }
  };

  const handleLiveStep = (side: ScoreSide, delta: 1 | -1) => {
    const latest = draftRef.current;
    const latestWalkover =
      latest.outcome === 'home_walkover_win' ||
      latest.outcome === 'away_walkover_win' ||
      latest.outcome === 'double_walkover';
    if (latestWalkover) return;

    const latestSet = threeSets(latest.sets)[activeSetIdx] ?? { home: 0, away: 0 };
    if (delta === 1 && !canIncrementScore(latestSet, side)) return;
    if (delta === -1 && latestSet[side] <= 0) return;

    const currentLog = matchingLog(memoryRef.current.log, latest.sets);
    const snapshot: PointSnapshot = {
      sets: latest.sets.map((s) => ({ ...s })),
      outcome: latest.outcome,
      log: currentLog.map((arr) => [...arr]),
      setIndex: activeSetIdx,
    };

    if (!applySetPointChange(activeSetIdx, side, latestSet[side] + delta)) {
      return;
    }

    setHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snapshot]);
    setMemory((prev) => ({
      ...prev,
      log:
        delta === 1
          ? withPoint(currentLog, activeSetIdx, side)
          : withoutPoint(currentLog, activeSetIdx, side),
    }));

    if (delta === 1) {
      const nextSet = { ...latestSet, [side]: latestSet[side] + 1 };
      setFlightEvent((prev) => ({ side, count: (prev?.count ?? 0) + 1 }));
      setPoppedSide((prev) => ({ side, count: (prev?.count ?? 0) + 1 }));
      buzz(getSetWinner(nextSet) ? [22, 50, 32] : 16);
    } else {
      buzz(10);
    }
  };

  const handleUndo = () => {
    const lastSnapshot = history.at(-1);
    if (lastSnapshot) {
      const latest = draftRef.current;
      const didChange = change({
        ...latest,
        sets: lastSnapshot.sets.map((s) => ({ ...s })),
        outcome: lastSnapshot.outcome,
      });
      if (!didChange) return;
      setHistory((prev) => prev.slice(0, -1));
      setMemory((prev) => ({
        ...prev,
        log: lastSnapshot.log.map((arr) => [...arr]),
      }));
      setActiveSetIdx(lastSnapshot.setIndex);
      buzz(10);
      return;
    }

    // Fallback: undo the most recent point stored in the session rally log
    const fallback = lastPoint(syncedLog, draftRef.current.sets, activeSetIdx);
    if (!fallback) return;
    const targetSet = threeSets(draftRef.current.sets)[fallback.setIndex]!;
    if (targetSet[fallback.side] <= 0) return;
    if (
      !applySetPointChange(
        fallback.setIndex,
        fallback.side,
        targetSet[fallback.side] - 1,
      )
    ) {
      return;
    }
    setActiveSetIdx(fallback.setIndex);
    setMemory((prev) => ({
      ...prev,
      log: withoutPoint(syncedLog, fallback.setIndex, fallback.side),
    }));
    buzz(10);
  };

  const handleOutcomeSelect = (nextOutcome: DisciplineOutcome) => {
    const latest = draftRef.current;
    const isReset = nextOutcome === 'pending';
    if (!isReset && !WALKOVER_LABEL[nextOutcome]) {
      change({ ...latest, outcome: nextOutcome });
      return;
    }
    const lost = [
      latest.sets.length > 0 && 'Sätze',
      isReset && latest.note && 'Notiz',
    ].filter(Boolean);
    if (
      lost.length > 0 &&
      !window.confirm(
        `Damit werden eingetragene Daten gelöscht: ${lost.join(' und ')}. Fortfahren?`,
      )
    ) {
      return;
    }
    const isChanged = change({
      ...latest,
      sets: [],
      outcome: nextOutcome,
      note: isReset ? undefined : latest.note,
    });
    if (!isChanged) return;
    removedThirdSetRef.current = null;
    setHistory([]);
    setMemory((prev) => ({ ...prev, log: [[], [], []] }));
    if (isReset) setActiveSetIdx(0);
  };

  const handlePlayerInput = (
    side: ScoreSide,
    slotIdx: number,
    value: string,
  ) => {
    const latest = draftRef.current;
    const key = side === 'home' ? 'homePlayers' : 'awayPlayers';
    const nextPlayers = [...latest[key]];
    nextPlayers[slotIdx] = value;
    change({ ...latest, [key]: nextPlayers });
  };

  const handleRosterQuickPick = (playerFullName: string) => {
    const latest = draftRef.current;
    const key = isHomeBvm ? 'homePlayers' : 'awayPlayers';
    const nextPlayers = [...latest[key]];
    const existingIdx = nextPlayers.indexOf(playerFullName);
    if (existingIdx !== -1) {
      nextPlayers[existingIdx] = '';
    } else {
      const emptyIdx = nextPlayers.findIndex((p) => !p.trim());
      if (emptyIdx !== -1) {
        nextPlayers[emptyIdx] = playerFullName;
      } else {
        nextPlayers[nextPlayers.length - 1] = playerFullName;
      }
    }
    change({ ...latest, [key]: nextPlayers });
  };

  const handleCourtChange = (courtRaw: string) => {
    const latest = draftRef.current;
    const num = courtRaw ? Number(courtRaw) : undefined;
    change({
      ...latest,
      court: num && num >= 1 && num <= 16 ? num : undefined,
    });
  };

  const handleNoteInput = (text: string) => {
    // Some phone keyboards ignore HTML maxLength
    const note = text.slice(0, MAX_NOTE_LENGTH);
    change({ ...draftRef.current, note: note || undefined });
  };

  const rosterQuery = rosterFilter.trim().toLowerCase();
  const teamRoster = bvmTeam ? rostersByTeamId?.get(bvmTeam.id) : undefined;
  const primaryPool = teamRoster
    ? [...teamRoster.men, ...teamRoster.women]
    : (bvmTeam?.roster ?? []).map((p, idx) => ({
        id: p.id,
        rank: p.rank ?? idx + 1,
        firstName: p.firstName,
        lastName: p.lastName,
        gender: p.gender,
      }));

  const filteredRoster = primaryPool
    .filter((p) =>
      meta.allowedGenders.includes(p.gender.toLowerCase() as 'm' | 'w'),
    )
    .filter((p) => {
      if (!rosterQuery) return true;
      return `${p.firstName} ${p.lastName}`.toLowerCase().includes(rosterQuery);
    });

  const lowerTeamSubs = bvmTeam
    ? lowerTeamsOf(bvmTeam, allTeams).flatMap((t) => {
        const r = rostersByTeamId?.get(t.id);
        const list = r
          ? [...r.men, ...r.women]
          : t.roster.map((p, idx) => ({
              id: p.id,
              rank: p.rank ?? idx + 1,
              firstName: p.firstName,
              lastName: p.lastName,
              gender: p.gender,
            }));
        return list
          .filter((p) =>
            meta.allowedGenders.includes(p.gender.toLowerCase() as 'm' | 'w'),
          )
          .filter((p) => {
            if (!rosterQuery) return true;
            return `${p.firstName} ${p.lastName}`
              .toLowerCase()
              .includes(rosterQuery);
          })
          .map((p) => ({
            ...p,
            teamShort: t.shortName,
          }));
      })
    : [];

  const renderScorePad = (side: ScoreSide, position: 'left' | 'right') => {
    const isHome = side === 'home';
    const isBvm = isHome === isHomeBvm;
    const teamLabel = shortTeamName(side);
    const players = (isHome ? draft.homePlayers : draft.awayPlayers)
      .filter((n) => n.trim().length > 0)
      .join(' / ');
    const score = currentSet[side];
    const otherScore = currentSet[isHome ? 'away' : 'home'];
    const canAdd = !isSpecialWalkover && canIncrementScore(currentSet, side);
    const isLeading = score > otherScore;
    const isWon = currentSetWinner === side;
    const isServing = server === side && !isSpecialWalkover;
    const didPop = poppedSide?.side === side;

    const maxDigits = Math.max(
      String(currentSet.home).length,
      String(currentSet.away).length,
    );

    return (
      <button
        key={side}
        type="button"
        aria-disabled={!canAdd}
        aria-label={`${isHome ? 'Heim' : 'Gast'} ${teamLabel}, ${score} Punkte, +1`}
        onClick={() => handleLiveStep(side, 1)}
        className={`bw-sc-pad is-${position} ${isBvm ? 'is-bvm' : ''} ${isWon ? 'is-won' : ''}`}
      >
        <span className="bw-sc-pad-meta">
          <span className="bw-sc-pad-team">{teamLabel}</span>
          <span className="bw-sc-pad-players">
            {players || (isHome ? 'Heim' : 'Gast')}
          </span>
        </span>

        <FitScoreNumber
          score={score}
          maxDigits={maxDigits}
          isLeading={isLeading}
          popKey={didPop ? `${side}-${poppedSide.count}` : undefined}
        />

        <span className="bw-sc-pad-foot">
          {isWon ? (
            <span>Satz gewonnen</span>
          ) : isServing ? (
            <>
              <span className="bw-sc-serve-dot" aria-hidden="true" />
              <span>Aufschlag {serviceCourt(score)}</span>
            </>
          ) : canAdd ? (
            <span>+1 Punkt</span>
          ) : (
            <span />
          )}
        </span>
      </button>
    );
  };

  return (
    <FullScreen
      title={meta.shortLabel}
      subtitle={meta.fullLabel}
      onClose={requestClose}
      aside={
        <span className="bw-cap-court-select-wrap">
          <label htmlFor="court-select" className="sr-only">
            Feld auswählen
          </label>
          <select
            id="court-select"
            value={draft.court ?? ''}
            onChange={(event) => handleCourtChange(event.target.value)}
            className="bw-cap-court-select"
          >
            <option value="">Feld –</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                Feld {n}
              </option>
            ))}
          </select>
          <Icon name="down" size={16} />
        </span>
      }
    >
      <div className="bw-full-tabs">
        <TabLine
          label="Eingabeart"
          panelId={panelId}
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'live', label: 'Zählen' },
            { value: 'direct', label: 'Sätze & Wertung' },
            { value: 'lineup', label: 'Spieler' },
          ]}
        />
      </div>

      <p role="status" className="sr-only">
        {spokenScore}
      </p>

      {tab === 'live' && (
        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={`${panelId}-live`}
          className="bw-sc-live"
        >
          <div className="bw-sc-top">
            <div className="bw-sc-setbar">
              {[0, 1, 2].map((idx) => {
                const locked = idx === 2 && !thirdAllowed;
                const s = paddedSets[idx]!;
                const w = getSetWinner(s);
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={locked || isSpecialWalkover}
                    aria-pressed={activeSetIdx === idx}
                    onClick={() => setActiveSetIdx(idx)}
                    className="bw-sc-setbtn"
                  >
                    <span className="bw-sc-setbtn-label">
                      Satz {idx + 1}
                      {w ? ' ✓' : ''}
                    </span>
                    <span className="bw-sc-setbtn-score">
                      <span className={s.home > s.away ? 'is-more' : undefined}>
                        {s.home}
                      </span>
                      :
                      <span className={s.away > s.home ? 'is-more' : undefined}>
                        {s.away}
                      </span>
                    </span>
                  </button>
                );
              })}

              <IconButton
                icon="swap"
                label="Seiten tauschen"
                aria-pressed={memory.isTurned}
                className={`bw-sc-swap-btn ${moment.isChangeEnds ? 'is-prompt' : ''}`}
                onClick={() =>
                  setMemory((prev) => ({ ...prev, isTurned: !prev.isTurned }))
                }
              />
            </div>

            <ScorerCourt
              currentSet={currentSet}
              outcome={draft.outcome}
              leftSide={leftSide}
              isHomeBvm={isHomeBvm}
              points={activeSetPoints}
              flightEvent={flightEvent}
            />

            {/* Moment / Umpire Call / Next Set */}
            {isSpecialWalkover ? (
              <div className="bw-sc-moment is-call">
                <span>
                  Sonderwertung aktiv ({WALKOVER_LABEL[draft.outcome]}).
                </span>
                <Button
                  kind="plain"
                  onClick={() => handleOutcomeSelect('pending')}
                >
                  Zurücksetzen (Offen)
                </Button>
              </div>
            ) : draft.outcome === 'home_retired' ||
              draft.outcome === 'away_retired' ? (
              <div className="bw-sc-moment is-call">
                <span>
                  {draft.outcome === 'home_retired'
                    ? `Aufgabe ${shortTeamName('home')} (${shortTeamName('away')} siegt)`
                    : `Aufgabe ${shortTeamName('away')} (${shortTeamName('home')} siegt)`}
                </span>
              </div>
            ) : currentSetWinner && !matchWinner && activeSetIdx < 2 ? (
              <div className="bw-sc-moment is-call">
                <Button
                  kind="main"
                  icon="right"
                  onClick={() => setActiveSetIdx(activeSetIdx + 1)}
                >
                  Weiter zu Satz {activeSetIdx + 2}
                </Button>
              </div>
            ) : matchWinner ? (
              <div className="bw-sc-moment is-call">
                <span>
                  Sieg für {shortTeamName(matchWinner)} (
                  {draft.sets.map((s) => `${s.home}:${s.away}`).join(', ')})
                </span>
              </div>
            ) : moment.text ? (
              <div className={`bw-sc-moment ${moment.isUrgent ? 'is-call' : ''}`}>
                {moment.isChangeEnds ? (
                  <>
                    <span className="bw-sc-moment-tag">{moment.text}</span>
                    <Button
                      kind="plain"
                      icon="swap"
                      onClick={() =>
                        setMemory((prev) => ({
                          ...prev,
                          isTurned: !prev.isTurned,
                        }))
                      }
                    >
                      Seiten tauschen
                    </Button>
                  </>
                ) : (
                  <span>
                    {moment.text}
                    {memory.isTurned ? ' (Seiten getauscht)' : ''}
                  </span>
                )}
              </div>
            ) : memory.isTurned ? (
              <div className="bw-sc-moment">
                <span>Seiten getauscht</span>
              </div>
            ) : null}
          </div>

          {!isSpecialWalkover && (
            <div className="bw-sc-pads-wrap">
              <div className="bw-sc-pads">
                {renderScorePad(leftSide, 'left')}
                {renderScorePad(rightSide, 'right')}
              </div>

              {/* Correction row under the pads: all buttons >= 56 px */}
              <div className="bw-sc-controls">
                <button
                  type="button"
                  aria-disabled={currentSet[leftSide] <= 0}
                  aria-label={`${leftSide === 'home' ? 'Heim' : 'Gast'} -1`}
                  onClick={() => handleLiveStep(leftSide, -1)}
                  className="bw-sc-ctrl-btn bw-sc-ctrl-left"
                >
                  <CaptainIcon name="minus" size={18} />
                  <span>1</span>
                </button>

                <button
                  type="button"
                  aria-disabled={!canUndo}
                  onClick={handleUndo}
                  className="bw-sc-ctrl-btn bw-sc-ctrl-undo"
                >
                  <CaptainIcon name="undo" size={18} />
                  <span>Rückgängig</span>
                </button>

                <button
                  type="button"
                  aria-disabled={currentSet[rightSide] <= 0}
                  aria-label={`${rightSide === 'home' ? 'Heim' : 'Gast'} -1`}
                  onClick={() => handleLiveStep(rightSide, -1)}
                  className="bw-sc-ctrl-btn bw-sc-ctrl-right"
                >
                  <CaptainIcon name="minus" size={18} />
                  <span>1</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'direct' && (
        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={`${panelId}-direct`}
          className="bw-full-body"
        >
          <div className="bw-sc-direct">
            <div className="space-y-3">
              <p className="bw-small">
                Satzergebnisse direkt eingeben (bis 21, 2 Punkte Vorsprung,
                höchstens 30:29 / 30:28).
              </p>

              {rangeWarning && (
                <div role="alert">
                  <Note tone="warning">{rangeWarning}</Note>
                </div>
              )}

              <div className="bw-sc-set-rows">
                {[0, 1, 2].map((idx) => {
                  const locked = idx === 2 && !thirdAllowed;
                  const s = paddedSets[idx]!;
                  return (
                    <div
                      key={idx}
                      className={`bw-sc-set-row ${locked || isSpecialWalkover ? 'is-locked' : ''}`}
                    >
                      <span className="font-semibold">Satz {idx + 1}</span>
                      <div className="bw-sc-set-inputs">
                        <input
                          type="number"
                          min={0}
                          max={30}
                          inputMode="numeric"
                          disabled={locked || isSpecialWalkover}
                          aria-label={`Satz ${idx + 1} Heim`}
                          value={s.home || ''}
                          placeholder="0"
                          onChange={(event) =>
                            handleDirectInput(idx, 'home', event.target.value)
                          }
                          className="bw-sc-num-input"
                        />
                        <span className="font-bold text-ink-soft" aria-hidden="true">
                          :
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          inputMode="numeric"
                          disabled={locked || isSpecialWalkover}
                          aria-label={`Satz ${idx + 1} Gast`}
                          value={s.away || ''}
                          placeholder="0"
                          onChange={(event) =>
                            handleDirectInput(idx, 'away', event.target.value)
                          }
                          className="bw-sc-num-input"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {!validation.valid && (
                <div role="alert">
                  <Note tone="bad">
                    <ul className="space-y-1">
                      {validation.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </Note>
                </div>
              )}
            </div>

            <div className="bw-sc-section">
              <SelectField
                id="discipline-outcome-select"
                label="Sonderwertung / Status"
                value={draft.outcome}
                onChange={(event) =>
                  handleOutcomeSelect(event.target.value as DisciplineOutcome)
                }
              >
                <option value="live">Live / In Arbeit</option>
                <option value="completed">Regulär beendet</option>
                <option value="home_walkover_win">
                  Kampflos für Heim (21:0, 21:0)
                </option>
                <option value="away_walkover_win">
                  Kampflos für Gast (0:21, 0:21)
                </option>
                <option value="double_walkover">
                  Beidseitig kampflos (0:0)
                </option>
                <option value="home_retired">Aufgabe Heim (Gast siegt)</option>
                <option value="away_retired">Aufgabe Gast (Heim siegt)</option>
                <option value="pending">Zurücksetzen (Offen)</option>
              </SelectField>

              <div className="bw-field">
                {/* Hint sits above the field so a phone keyboard never hides it */}
                <div className="bw-sc-note-head">
                  <label htmlFor="discipline-note-input" className="bw-label mb-0">
                    Notiz (optional)
                  </label>
                  <p
                    id="discipline-note-hint"
                    role="status"
                    className="bw-sc-note-hint"
                  >
                    {noteHint}
                  </p>
                </div>
                <input
                  id="discipline-note-input"
                  type="text"
                  value={draft.note ?? ''}
                  maxLength={MAX_NOTE_LENGTH}
                  aria-describedby="discipline-note-hint"
                  onChange={(event) => handleNoteInput(event.target.value)}
                  placeholder="z. B. Aufgabe bei 11:14"
                  className="bw-input"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'lineup' && (
        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={`${panelId}-lineup`}
          className="bw-full-body"
        >
          <div className="bw-sc-direct">
            <div className="space-y-2.5">
              <p className="font-semibold bw-cap-name">Heim ({homeTeamName})</p>
              {draft.homePlayers.map((val, idx) => (
                <input
                  key={`h-${idx}`}
                  type="text"
                  aria-label={`Heim Spieler ${idx + 1}`}
                  value={val}
                  onChange={(event) =>
                    handlePlayerInput('home', idx, event.target.value)
                  }
                  placeholder={`Spieler/in ${idx + 1}`}
                  className="bw-input"
                />
              ))}
              {dupWarningHome.length > 0 && (
                <Note tone="warning">
                  Doppelter Eintrag: {dupWarningHome.join(', ')}.
                </Note>
              )}
            </div>

            <div className="space-y-2.5">
              <p className="font-semibold bw-cap-name">Gast ({awayTeamName})</p>
              {draft.awayPlayers.map((val, idx) => (
                <input
                  key={`a-${idx}`}
                  type="text"
                  aria-label={`Gast Spieler ${idx + 1}`}
                  value={val}
                  onChange={(event) =>
                    handlePlayerInput('away', idx, event.target.value)
                  }
                  placeholder={`Spieler/in ${idx + 1}`}
                  className="bw-input"
                />
              ))}
              {dupWarningAway.length > 0 && (
                <Note tone="warning">
                  Doppelter Eintrag: {dupWarningAway.join(', ')}.
                </Note>
              )}
            </div>

            {(filteredRoster.length > 0 ||
              lowerTeamSubs.length > 0 ||
              rosterFilter) && (
              <div className="bw-sc-section">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    Meldeliste {bvmTeam?.shortName}
                  </span>
                  {lowerTeamSubs.length > 0 && (
                    <Button
                      kind="quiet"
                      onClick={() => setShowSubs((prev) => !prev)}
                    >
                      {showSubs
                        ? 'Ersatz ausblenden'
                        : `Ersatz (+${lowerTeamSubs.length})`}
                    </Button>
                  )}
                </div>

                <input
                  type="search"
                  aria-label="Spieler in Meldeliste suchen"
                  value={rosterFilter}
                  onChange={(event) => setRosterFilter(event.target.value)}
                  placeholder="Aus Meldeliste filtern …"
                  className="bw-input"
                />

                <div className="bw-wiz-subs">
                  {filteredRoster.map((p) => {
                    const fullName = `${p.firstName} ${p.lastName}`;
                    const selected = bvmPlayers.includes(fullName);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleRosterQuickPick(fullName)}
                        className="bw-wiz-sub-chip"
                      >
                        <span className="bw-wiz-player-rank">{p.rank}.</span>
                        <span>{fullName}</span>
                      </button>
                    );
                  })}
                </div>

                {showSubs && lowerTeamSubs.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <p className="bw-small">Ersatz aus tieferen Teams</p>
                    <div className="bw-wiz-subs">
                      {lowerTeamSubs.map((p) => {
                        const fullName = `${p.firstName} ${p.lastName}`;
                        const selected = bvmPlayers.includes(fullName);
                        return (
                          <button
                            key={`${p.teamShort}-${p.id}`}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => handleRosterQuickPick(fullName)}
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
              </div>
            )}
          </div>
        </div>
      )}

      {/* Always-visible save status + close footer */}
      <div className="bw-full-foot">
        <div
          key={saveCount}
          role="status"
          className={`bw-sc-save ${
            problem
              ? 'is-problem'
              : saveCount > 0
                ? 'is-saved is-flash'
                : ''
          }`}
        >
          {problem ? (
            <>
              <Icon name="warning" size={18} />
              <span>{problem}</span>
            </>
          ) : openSaves > 0 ? (
            <span>Speichert …</span>
          ) : remoteSyncNotice ? (
            <>
              <Icon name="info" size={18} />
              <span>Von anderem Gerät aktualisiert</span>
            </>
          ) : saveCount > 0 ? (
            <>
              <Icon name="check" size={18} />
              <span>Gespeichert</span>
            </>
          ) : (
            <span>Speichert automatisch</span>
          )}
        </div>

        <Button kind="main" onClick={requestClose}>
          Fertig
        </Button>
      </div>
    </FullScreen>
  );
}
