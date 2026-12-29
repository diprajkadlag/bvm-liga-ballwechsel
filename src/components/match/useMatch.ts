import { useEffect, useMemo, useRef, useState } from 'react';
import { useCaptainAuth } from '../../context/CaptainAuthContext';
import { useLeagueData } from '../../context/LeagueDataContext';
import { describeTie, venueOf, type Side } from '../../design/matchView';
import { useNow } from '../../design/useNow';
import { summarizeTie } from '../../domain/aggregation';
import {
  buildPublicLiveMatchUrl,
  generateGuestLineupToken,
  mergeGuestLineupIntoDisciplines,
} from '../../domain/guestLineup';
import { buildReportContent } from '../../domain/matchReport';
import { createEmptyDisciplines } from '../../domain/scoring';
import { readCaptainGuestToken } from '../../services/data/firestoreAuthProof';
import {
  clearGuestLineup,
  publishGuestLineupToken,
  subscribeGuestLineup,
} from '../../services/data/guestLineupService';
import { readWaitingEntries } from '../../services/data/offlineQueue';
import { createReportFile } from '../../services/report/createReportFile';
import { getReportState, loadReport } from '../../services/report/reportStorage';
import {
  getDisciplineOrderForTie,
  type DisciplineCode,
  type DisciplineMatch,
  type GuestLineup,
  type Tie,
} from '../../types/domain';
import { downloadFile } from '../../utils/downloadFile';
import { buildSingleTieIcs, downloadIcsFile } from '../../utils/icsExport';
import {
  applyAutoSortToDisciplines,
  validateDisciplineLineupFromNames,
} from '../../utils/lineupRules';
import { shareOrCopyLink } from '../../utils/shareLink';
import { describeSets } from './disciplineView';

const MESSAGE_MS = 4000;

const NO_DISCIPLINES = {
  disciplines: [] as DisciplineMatch[],
  opponentSlotsFromGuest: new Set<DisciplineCode>(),
};

/**
 * All state, derivations and actions for the page of one match.
 * `tie` is the stored match; `shownTie` merges in names sent through the guest link.
 */
export function useMatch(tieId: string, guestToken: string | null) {
  const {
    clubConfig,
    seasonId,
    isArchivedSeason,
    adapterMode,
    syncStatus,
    ties,
    teams,
    teamsById,
    venuesById,
    rostersByTeamId,
    saveTie,
    saveDiscipline,
    resetTie,
  } = useLeagueData();
  const { isUnlocked } = useCaptainAuth();
  const now = useNow();

  const [guestLineup, setGuestLineup] = useState<GuestLineup | null>(null);
  const [isReportOpen, setReportOpen] = useState(false);
  const [isPdfBusy, setPdfBusy] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const messageTimer = useRef(0);

  useEffect(() => () => window.clearTimeout(messageTimer.current), []);

  const say = (text: string) => {
    window.clearTimeout(messageTimer.current);
    setMessage(text);
    messageTimer.current = window.setTimeout(() => setMessage(null), MESSAGE_MS);
  };

  const tie = useMemo(() => ties.find((item) => item.id === tieId), [ties, tieId]);
  const hasTie = tie !== undefined;

  useEffect(() => {
    if (!hasTie) {
      setGuestLineup(null);
      return undefined;
    }
    return subscribeGuestLineup(seasonId, tieId, setGuestLineup);
  }, [seasonId, tieId, hasTie]);

  const team = tie ? teamsById.get(tie.teamId) : undefined;
  const venue = tie ? venuesById.get(tie.venueId) : undefined;
  const hall = tie ? venueOf(tie, venuesById) : undefined;
  const nameMode = clubConfig?.privacy.playerNameMode ?? 'full';

  const order = useMemo(
    () => getDisciplineOrderForTie(tie ?? [], team?.scoringFormat),
    [tie, team?.scoringFormat],
  );
  const scoringFormat =
    team?.scoringFormat ?? (order.length === 6 ? 'nrw-6-21' : 'nrw-8-21');

  const { disciplines, opponentSlotsFromGuest } = useMemo(() => {
    if (!tie) return NO_DISCIPLINES;
    const base = createEmptyDisciplines(scoringFormat).map(
      (empty) => tie.disciplines.find((d) => d.code === empty.code) ?? empty,
    );
    return mergeGuestLineupIntoDisciplines(base, guestLineup, tie.isHome, tie.status);
  }, [tie, scoringFormat, guestLineup]);

  const shownTie = useMemo(() => (tie ? { ...tie, disciplines } : undefined), [tie, disciplines]);
  const summary = useMemo(() => (shownTie ? summarizeTie(shownTie) : undefined), [shownTie]);
  const view = useMemo(
    () => (shownTie ? describeTie(shownTie, team, now.getTime()) : undefined),
    [shownTie, team, now],
  );
  const disciplineViews = useMemo(
    () =>
      tie
        ? disciplines.map((match) => describeSets(match, tie.isHome, nameMode))
        : [],
    [tie, disciplines, nameMode],
  );

  // Track the latest point scored during a live match for the flight animation
  const totalPoints = useMemo(
    () =>
      disciplines.reduce<[number, number]>(
        (sum, d) =>
          d.sets.reduce<[number, number]>(
            ([h, g], set) => [h + set.home, g + set.away],
            sum,
          ),
        [0, 0],
      ),
    [disciplines],
  );
  const prevPoints = useRef(totalPoints);
  const [lastPoint, setLastPoint] = useState<{ side: Side; count: number }>();
  useEffect(() => {
    const [homeBefore, guestBefore] = prevPoints.current;
    const [homeNow, guestNow] = totalPoints;
    prevPoints.current = totalPoints;
    if (homeNow <= homeBefore && guestNow <= guestBefore) return;
    const side: Side = homeNow - homeBefore >= guestNow - guestBefore ? 'home' : 'guest';
    setLastPoint((prev) => ({ side, count: (prev?.count ?? 0) + 1 }));
  }, [totalPoints]);

  const canEdit = isUnlocked && !isArchivedSeason && !guestToken;

  // Preload PDF library when captain unlocks, because halls often have weak reception
  useEffect(() => {
    if (canEdit) void import('jspdf').catch(() => {});
  }, [canEdit]);

  // Read again when the report dialog closes: it can hold new signatures
  const reportState = useMemo(
    () =>
      shownTie && !isReportOpen
        ? getReportState({
            tie: shownTie,
            team,
            venue,
            rosters: rostersByTeamId.values(),
          })
        : 'open',
    [shownTie, team, venue, rostersByTeamId, isReportOpen],
  );

  // Not after the end of a match: the ranks of today say nothing about it, and
  // nobody can change its lineup any more.
  const isLineupChecked =
    tie?.status !== 'completed' && tie?.status !== 'cancelled';

  const lineupCheck = useMemo(() => {
    if (!tie || !team || !isLineupChecked) return null;
    return validateDisciplineLineupFromNames(
      disciplines,
      tie.isHome,
      team.number,
      team.id,
      rostersByTeamId,
      teams,
    );
  }, [tie, team, isLineupChecked, disciplines, rostersByTeamId, teams]);

  const sortedDisciplines = useMemo(
    () =>
      tie && team && isLineupChecked
        ? applyAutoSortToDisciplines(
            disciplines,
            tie.isHome,
            team.id,
            rostersByTeamId,
            teams,
          )
        : disciplines,
    [tie, team, isLineupChecked, disciplines, rostersByTeamId, teams],
  );

  if (!tie || !shownTie || !summary || !view) return null;

  const bvmKey = tie.isHome ? 'homePlayers' : 'awayPlayers';
  const oppKey = tie.isHome ? 'awayPlayers' : 'homePlayers';
  const isGuestLinkOpen = Boolean(
    tie.guestLineupEnabled || tie.guestLineupToken,
  );
  const guestShareToken =
    tie.guestLineupToken ?? readCaptainGuestToken(seasonId, tie.id);
  const isDecided = summary.decidedDisciplines === order.length;

  const isGuestOpen =
    !isArchivedSeason && tie.status !== 'completed' && tie.status !== 'cancelled';
  const isValidGuest =
    isGuestOpen &&
    guestToken !== null &&
    (adapterMode === 'firebase'
      ? isGuestLinkOpen && guestToken.length >= 8
      : Boolean(tie.guestLineupToken) && guestToken === tie.guestLineupToken);
  // Before the first answer of the database nobody knows if the link is open
  const isGuestLinkUnknown =
    isGuestOpen &&
    adapterMode === 'firebase' &&
    !isGuestLinkOpen &&
    syncStatus !== 'synced_live';
  const isGuestWaiting = readWaitingEntries(seasonId).some(
    (entry) => entry.field === 'guestLink' && entry.match.id === tie.id,
  );

  // The result comes from turnier.de, and no captain corrected it in the app
  const isOfficialResult = tie.status === 'completed' && !tie.lockedByCaptain;

  const share = async () => {
    const scorePart = view.score ? `, ${view.score[0]}:${view.score[1]}` : '';
    const result = await shareOrCopyLink(
      `${view.homeName} gegen ${view.guestName}${scorePart}`,
      buildPublicLiveMatchUrl(tie.id, seasonId),
    );
    if (result === 'copied') {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 3000);
      say('Live-Link kopiert — nur zum Zuschauen (ohne Bearbeitung).');
      return;
    }
    if (result === 'shared') {
      say('Link geteilt.');
    }
  };

  const saveCalendar = () => {
    const filename = `bvm-liga-${tie.id}.ics`;
    downloadIcsFile(filename, buildSingleTieIcs({ tie, team, venue: hall, seasonId }));
    say(`Download gestartet: ${filename}`);
  };

  const savePdf = async () => {
    setPdfBusy(true);
    try {
      const content = buildReportContent({
        tie: shownTie,
        team,
        venue: hall,
        rosters: rostersByTeamId.values(),
        nameMode,
      });
      const file = await createReportFile(tie, content);
      downloadFile(file, file.name);
      say(`Download gestartet: ${file.name}`);
    } catch {
      say(
        'Das PDF konnte nicht erstellt werden. Bitte mit Internet noch einmal versuchen.',
      );
    } finally {
      setPdfBusy(false);
    }
  };

  const openReport = () => {
    if (canEdit || loadReport(tie.id).signed) setReportOpen(true);
    else void savePdf();
  };

  const prepareGuestLink = async (): Promise<boolean> => {
    if (isGuestLinkOpen && guestShareToken) {
      return true;
    }
    if (
      isGuestLinkOpen &&
      !window.confirm(
        'Ein anderes Handy hat schon einen Gegner-Link erstellt. Ein neuer Link macht den alten ungültig. Neuen Link erstellen?',
      )
    ) {
      return false;
    }
    const token = guestShareToken ?? generateGuestLineupToken();
    await Promise.all([
      publishGuestLineupToken(seasonId, tie.id, token),
      saveTie({
        ...shownTie,
        guestLineupToken: adapterMode === 'firebase' ? undefined : token,
        guestLineupEnabled: true,
      }),
    ]);
    return true;
  };

  const revokeGuestLink = async () => {
    const [isClosed] = await Promise.all([
      publishGuestLineupToken(seasonId, tie.id, null),
      saveTie({ ...shownTie, guestLineupToken: null, guestLineupEnabled: false }),
    ]);
    say(
      isClosed
        ? 'Gegner-Link gesperrt — Änderungen durch Gegner gestoppt.'
        : 'Der Gegner-Link ist noch offen. Er wird gesperrt, sobald dieses Handy senden kann (Internet und richtige Team-PIN nötig).',
    );
  };

  const clearOpponentNames = async () => {
    const nowIso = new Date().toISOString();
    const hasGuestMarked = opponentSlotsFromGuest.size > 0;
    const cleared = disciplines.map((d) =>
      hasGuestMarked && !opponentSlotsFromGuest.has(d.code)
        ? d
        : { ...d, [oppKey]: d[oppKey].map(() => ''), updatedAt: nowIso },
    );
    setGuestLineup(null);
    await Promise.all([
      clearGuestLineup(seasonId, tie),
      saveTie({ ...tie, disciplines: cleared }),
    ]);
    say('Gegner-Aufstellung geleert.');
  };

  const resetMatch = async (): Promise<boolean> => {
    if ((await resetTie(tie.id)) === 'sync_error') return false;
    setGuestLineup(null);
    await Promise.all([
      clearGuestLineup(seasonId, tie),
      publishGuestLineupToken(seasonId, tie.id, null),
    ]);
    return true;
  };

  const updateTie = async (next: Tie) => {
    if (next.status === 'completed' && isGuestLinkOpen) {
      await Promise.all([
        publishGuestLineupToken(seasonId, tie.id, null),
        saveTie({ ...next, guestLineupToken: null, guestLineupEnabled: false }),
      ]);
      return;
    }
    await saveTie(next);
  };

  const canSortLineup = sortedDisciplines !== disciplines;

  const sortLineup = async () => {
    if (!team) return;
    await saveTie({
      ...tie,
      disciplines: sortedDisciplines,
    });
    say('Doppel und Einzel nach der Rangliste sortiert.');
  };

  const saveLineup = async (next: DisciplineMatch[]): Promise<boolean | void> => {
    if (
      isOfficialResult &&
      next.some((d) => !disciplines.includes(d)) &&
      !window.confirm(
        'Diese Aufstellung kommt von turnier.de. Trotzdem hier ändern?',
      )
    ) {
      return false;
    }
    const { status } = await saveTie({ ...tie, disciplines: next });
    // For 'sync_error' the page shows a message of its own
    if (status !== 'sync_error') {
      say('Aufstellung gespeichert.');
    }
  };

  return {
    tie,
    shownTie,
    summary,
    view,
    disciplineViews,
    disciplineCount: order.length,
    team,
    venue,
    hall,
    nameMode,
    now,
    disciplines,
    lastPoint,
    canEdit,
    syncErrorMode: syncStatus === 'sync_error' ? adapterMode : null,
    message,
    linkCopied,
    isPdfBusy,
    isReportOpen,
    setReportOpen,
    share,
    saveCalendar,
    openReport,
    guest: {
      lineup: guestLineup,
      setLineup: setGuestLineup,
      isValid: isValidGuest,
      isUnknown: isGuestLinkUnknown,
      isWaiting: isGuestWaiting,
      shareToken: guestShareToken,
      isLinkActive: isGuestLinkOpen,
      slots: opponentSlotsFromGuest,
    },
    captain: {
      filledLineupCount: disciplines.filter((d) =>
        d[bvmKey].every((name) => name.trim().length > 0),
      ).length,
      isLineupChecked,
      isOfficialResult,
      lineupCheck,
      report: isDecided || reportState !== 'open' ? reportState : null,
      isStillPlanned:
        tie.status === 'scheduled' &&
        disciplines.some((d) => d.sets.length > 0 || d.outcome !== 'pending'),
      goLive: () => void saveTie({ ...shownTie, status: 'live' }),
      sortLineup: canSortLineup ? () => void sortLineup() : undefined,
      saveLineup,
      saveGame: async (next: DisciplineMatch): Promise<string | void> => {
        const { status } = await saveDiscipline(shownTie, next.code, next);
        if (status !== 'sync_error') return;
        return adapterMode === 'local'
          ? 'Noch nicht gespeichert'
          : 'Noch nicht gesendet';
      },
      prepareGuestLink,
      revokeGuestLink,
      clearOpponentNames,
      resetMatch,
      updateTie,
    },
  };
}
