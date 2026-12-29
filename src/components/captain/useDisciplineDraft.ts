import { useCallback, useEffect, useRef, useState } from 'react';
import { validateDisciplineSets } from '../../domain/scoring';
import { DISCIPLINE_META, type DisciplineMatch } from '../../types/domain';

export function withAllPlayerSlots(
  discipline: DisciplineMatch,
  playerSlots: number = DISCIPLINE_META[discipline.code].playerSlots,
): DisciplineMatch {
  const fill = (names: readonly string[]) =>
    Array.from({ length: playerSlots }, (_, index) => names[index] ?? '');
  return {
    ...discipline,
    homePlayers: fill(discipline.homePlayers),
    awayPlayers: fill(discipline.awayPlayers),
    sets: discipline.sets.map((set) => ({ ...set })),
  };
}

/**
 * All that a captain can enter, as one string. `updatedAt` is omitted so our
 * own save echoing back from storage is never mistaken for a remote edit.
 */
export function toEntryText(discipline: DisciplineMatch): string {
  return JSON.stringify([
    discipline.court ?? null,
    discipline.homePlayers.map((name) => name.trim()),
    discipline.awayPlayers.map((name) => name.trim()),
    discipline.sets.map((s) => [s.home, s.away]),
    discipline.outcome,
    discipline.note ?? '',
  ]);
}

export function hasValidSets(discipline: DisciplineMatch): boolean {
  return validateDisciplineSets(discipline.sets, discipline.outcome).valid;
}

/** A result with a typing error stays on screen, but is not persisted yet. */
export function isUnsavedInvalid(
  draft: DisciplineMatch,
  lastKnownEntry?: string,
): boolean {
  return !hasValidSets(draft) && toEntryText(draft) !== lastKnownEntry;
}

/**
 * Manages a discipline draft with optimistic saving, official-result edit guard,
 * out-of-order echo suppression, and clear saved/problem status for the footer.
 */
export function useDisciplineDraft(
  discipline: DisciplineMatch,
  onSave: (next: DisciplineMatch) => Promise<string | void>,
  isOfficialResult: boolean,
) {
  const { playerSlots } = DISCIPLINE_META[discipline.code];
  const [draft, setDraft] = useState<DisciplineMatch>(() =>
    withAllPlayerSlots(discipline, playerSlots),
  );
  const draftRef = useRef<DisciplineMatch>(draft);
  // Last app state plus any in-flight own saves waiting for acknowledgement
  const knownEntriesRef = useRef<string[]>([toEntryText(draft)]);
  const mayChangeRef = useRef(!isOfficialResult);
  const [openSaves, setOpenSaves] = useState(0);
  const [saveCount, setSaveCount] = useState(0);
  const [saveProblem, setSaveProblem] = useState<string | void>();
  const [remoteSyncNotice, setRemoteSyncNotice] = useState(false);

  useEffect(() => {
    // Wait until our own in-flight saves settle so an older echo never reverts a tap
    if (openSaves > 0) return;
    const incoming = withAllPlayerSlots(discipline, playerSlots);
    const incomingKey = toEntryText(incoming);
    const knownIndex = knownEntriesRef.current.indexOf(incomingKey);
    if (knownIndex !== -1) {
      knownEntriesRef.current.splice(0, knownIndex);
      return;
    }
    // Preserve un-persisted invalid draft edits while the user corrects a typo
    if (isUnsavedInvalid(draftRef.current, knownEntriesRef.current.at(-1))) {
      return;
    }
    knownEntriesRef.current = [incomingKey];
    draftRef.current = incoming;
    setDraft(incoming);
    setRemoteSyncNotice(true);
  }, [discipline, playerSlots, openSaves]);

  useEffect(() => {
    if (!remoteSyncNotice) return undefined;
    const timer = window.setTimeout(() => setRemoteSyncNotice(false), 3000);
    return () => window.clearTimeout(timer);
  }, [remoteSyncNotice]);

  const persist = useCallback(
    async (next: DisciplineMatch) => {
      knownEntriesRef.current.push(toEntryText(next));
      setOpenSaves((count) => count + 1);
      try {
        const problem = await onSave(next);
        setSaveProblem(problem);
        if (!problem) setSaveCount((count) => count + 1);
      } catch {
        setSaveProblem('Noch nicht gespeichert');
      } finally {
        setOpenSaves((count) => count - 1);
      }
    },
    [onSave],
  );

  /** Applies a change; asks once before changing an official turnier.de result. */
  const change = useCallback(
    (next: DisciplineMatch): boolean => {
      if (!mayChangeRef.current) {
        if (
          !window.confirm(
            'Dieses Ergebnis kommt von turnier.de. Trotzdem hier ändern?',
          )
        ) {
          return false;
        }
        mayChangeRef.current = true;
      }
      draftRef.current = next;
      setDraft(next);
      if (hasValidSets(next)) {
        void persist(next);
      }
      return true;
    },
    [persist],
  );

  const hasUnsavedChanges = useCallback(
    () => isUnsavedInvalid(draftRef.current, knownEntriesRef.current.at(-1)),
    [],
  );

  return {
    draft,
    draftRef,
    change,
    openSaves,
    saveCount,
    saveProblem,
    remoteSyncNotice,
    hasUnsavedChanges,
  };
}
