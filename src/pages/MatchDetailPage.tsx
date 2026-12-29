import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CaptainToolbar } from '../components/captain/CaptainToolbar';
import { CourtScorerDrawer } from '../components/captain/CourtScorerDrawer';
import { LineupWizardModal } from '../components/captain/LineupWizardModal';
import { OpponentLineupShareModal } from '../components/captain/OpponentLineupShareModal';
import { CaptainNotices } from '../components/match/CaptainNotices';
import { DisciplineList } from '../components/match/DisciplineList';
import { MatchHero } from '../components/match/MatchHero';
import {
  describeTableContext,
  MatchStandings,
} from '../components/match/MatchStandings';
import { MatchVenue } from '../components/match/MatchVenue';
import {
  OfficialCommentList,
  useOfficialMatchUrl,
} from '../components/match/OfficialCommentList';
import { OpponentLineupPanel } from '../components/match/OpponentLineupPanel';
import { RunningCourts } from '../components/match/RunningCourts';
import { useMatch } from '../components/match/useMatch';
import { MatchReportModal } from '../components/report/MatchReportModal';
import { useCaptainAuth } from '../context/CaptainAuthContext';
import { useLeagueData } from '../context/LeagueDataContext';
import { useOfficialComments } from '../context/OfficialCommentsContext';
import { Button, ButtonAnchor, ButtonLink } from '../design/Button';
import '../design/match.css';
import { MatchRow, MatchRows } from '../design/MatchRow';
import { describeTie, venueOf } from '../design/matchView';
import { SectionHead } from '../design/SectionHead';
import { Empty, LoadError, Loading, Note } from '../design/States';
import type { DisciplineCode } from '../types/domain';

/** Page of one match (`/match/:tieId`). `?guestLineup=…` opens the guest lineup form. */
export function MatchDetailPage() {
  const { tieId = '' } = useParams<{ tieId: string }>();
  const { loading, error, reload, ties, withSeasonParam } = useLeagueData();

  if (loading) {
    return (
      <div className="bw-match-loading">
        <Loading text="Begegnung wird geladen" />
      </div>
    );
  }
  if (error) return <LoadError message={error} onRetry={() => void reload()} />;
  if (!ties.some((tie) => tie.id === tieId)) {
    return (
      <div className="pt-6 md:pt-10">
        <h1 className="bw-display">Begegnung nicht gefunden</h1>
        <Empty
          title="Dieses Spiel gibt es nicht"
          action={
            <>
              <ButtonLink kind="main" to={withSeasonParam('/spielplan')}>
                Zum Spielplan
              </ButtonLink>
              <ButtonLink kind="quiet" to={withSeasonParam('/teams')}>
                Zu den Mannschaften
              </ButtonLink>
            </>
          }
        >
          Der Link ist ungültig oder diese Begegnung ist nicht mehr hinterlegt.
        </Empty>
      </div>
    );
  }

  // A link to the other leg opens the same route: key resets local page state cleanly
  return <MatchPage key={tieId} tieId={tieId} />;
}

type OpenDialog = 'lineup' | 'guest-link' | null;

function MatchPage({ tieId }: { tieId: string }) {
  const [searchParams] = useSearchParams();
  const guestToken = searchParams.get('guestLineup');
  const {
    seasonId,
    isArchivedSeason,
    withSeasonParam,
    ties,
    teams,
    venuesById,
    rostersByTeamId,
    standingsByTeamId,
    exportTiesJson,
    importTiesJson,
    resetLocalOverrides,
  } = useLeagueData();
  const { openPinModal, lock } = useCaptainAuth();
  const { comments } = useOfficialComments();
  const officialUrl = useOfficialMatchUrl(tieId);
  const match = useMatch(tieId, guestToken);

  const [activeCode, setActiveCode] = useState<DisciplineCode | null>(null);
  const [editingCode, setEditingCode] = useState<DisciplineCode | null>(null);
  const [dialog, setDialog] = useState<OpenDialog>(null);

  if (!match) return null;

  const {
    tie,
    shownTie,
    summary,
    view,
    disciplineViews,
    disciplineCount,
    team,
    hall,
    nameMode,
    now,
    disciplines,
    lastPoint,
    canEdit,
    captain,
    guest,
  } = match;

  const { state } = view;
  const isBefore =
    state === 'upcoming' || state === 'postponed' || state === 'begun';
  const isLive = state === 'live';
  const isPlayed = view.isPlayed;

  const runningViews = isLive
    ? disciplineViews.filter((item) => item.state === 'live')
    : [];
  const hasDisciplineContent = disciplineViews.some(
    (item) =>
      item.state !== 'coming' ||
      item.homePlayers.length > 0 ||
      item.guestPlayers.length > 0,
  );
  const showDisciplines =
    canEdit ||
    (state !== 'cancelled' && !tie.tieWalkover && hasDisciplineContent);

  const ownComments = comments[tie.id] ?? [];
  const standings = standingsByTeamId.get(tie.teamId);
  const tableContext = standings
    ? describeTableContext(view, standings.rows, isArchivedSeason)
    : null;
  const otherLegs = ties
    .filter(
      (other) =>
        other.teamId === tie.teamId &&
        other.opponentName === tie.opponentName &&
        other.id !== tie.id,
    )
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const otherLegTitle =
    otherLegs.every((other) => other.scheduledAt < tie.scheduledAt)
      ? 'Hinspiel'
      : otherLegs.every((other) => other.scheduledAt > tie.scheduledAt)
        ? 'Rückspiel'
        : 'Weitere Begegnungen';

  const editingDiscipline = editingCode
    ? disciplines.find((d) => d.code === editingCode) ?? null
    : null;

  const pdfButton = (
    <Button
      icon="download"
      disabled={match.isPdfBusy}
      onClick={match.openReport}
      aria-label="Spielbericht als PDF"
      className="shrink-0 whitespace-nowrap"
    >
      {match.isPdfBusy ? 'Moment' : 'Als PDF'}
    </Button>
  );

  const commentChars = ownComments.reduce((sum, item) => sum + item.text.length, 0);
  // Calibrated height estimates at 1280 px (~540 px column width) so no column leaves > 300 px empty
  const commentsHeight =
    ownComments.length > 0
      ? 48 + ownComments.length * 46 + Math.round(commentChars * 0.24)
      : 0;
  const tableHeight = standings ? 140 + standings.rows.length * 52 : 0;
  const venueHeight = !isBefore ? 210 : 0;
  const otherLegsHeight = otherLegs.length > 0 ? 120 : 0;

  // Huge comment threads (e.g. 9 comments / 2300 chars) sit full-width below the balanced grid
  const commentsFullWidth = ownComments.length > 0 && commentsHeight > 850;
  const hasLowerComments =
    (isPlayed || isLive) && ownComments.length > 0 && !commentsFullWidth;
  // Decision #8: put Rückspiel/Hinspiel and Halle under Kommentare. Only move Halle
  // under Tabelle when Kommentare + Rückspiel + Halle would exceed Tabelle by > 280 px.
  const venueUnderTable =
    hasLowerComments &&
    Boolean(standings && standings.rows.length > 0) &&
    !isBefore &&
    commentsHeight + otherLegsHeight + venueHeight - tableHeight > 280;

  const commentsSection = ownComments.length > 0 && (
    <section
      key="comments"
      className={hasLowerComments ? undefined : 'bw-section'}
      aria-labelledby="match-comments-heading"
    >
      <SectionHead
        id="match-comments-heading"
        title={ownComments.length === 1 ? 'Kommentar' : 'Kommentare'}
        action={
          officialUrl && (
            <ButtonAnchor
              kind="quiet"
              icon="external"
              href={officialUrl}
              className="shrink-0 whitespace-nowrap"
            >
              Auf turnier.de
            </ButtonAnchor>
          )
        }
      />
      <OfficialCommentList tieId={tie.id} hideLink />
    </section>
  );

  const standingsSection = standings && standings.rows.length > 0 && (
    <section key="table" aria-labelledby="match-table-heading">
      <SectionHead
        id="match-table-heading"
        title={isArchivedSeason ? 'Abschlusstabelle' : 'Tabelle'}
        lead={tableContext}
        action={
          <ButtonLink
            kind="quiet"
            to={withSeasonParam(`/teams?team=${tie.teamId}&tab=tabelle`)}
            className="shrink-0 whitespace-nowrap"
          >
            Ganze Tabelle
          </ButtonLink>
        }
      />
      <MatchStandings
        standings={standings}
        opponentName={tie.opponentName}
      />
    </section>
  );

  const otherLegsSection = otherLegs.length > 0 && (
    <section key="other-leg" aria-labelledby="match-other-leg-heading">
      <SectionHead id="match-other-leg-heading" title={otherLegTitle} />
      <MatchRows hasNet={otherLegs.some((other) => other.status !== 'cancelled')}>
        {otherLegs.map((other) => (
          <MatchRow
            key={other.id}
            view={describeTie(other, team, now.getTime())}
            venue={venueOf(other, venuesById)}
            to={withSeasonParam(`/match/${other.id}`)}
          />
        ))}
      </MatchRows>
    </section>
  );

  const venueSection = !isBefore && (
    <section key="venue" aria-labelledby="match-venue-heading">
      <SectionHead id="match-venue-heading" title="Halle" />
      <MatchVenue hall={hall} onSaveCalendar={match.saveCalendar} />
    </section>
  );

  const officialSection = ownComments.length === 0 && officialUrl && (
    <section key="official" aria-labelledby="match-official-heading">
      <SectionHead id="match-official-heading" title="Verband" />
      <ButtonAnchor kind="quiet" icon="external" href={officialUrl}>
        Begegnung auf dbv.turnier.de öffnen
      </ButtonAnchor>
    </section>
  );

  const leftColumnBlocks = hasLowerComments
    ? [commentsSection, otherLegsSection, !venueUnderTable && venueSection].filter(
        Boolean,
      )
    : [standingsSection].filter(Boolean);

  const rightColumnBlocks = hasLowerComments
    ? [standingsSection, venueUnderTable && venueSection].filter(Boolean)
    : [otherLegsSection, venueSection, officialSection].filter(Boolean);

  // Before a match with only a tiny other-leg block next to a tall table, stack full-width instead of leaving empty air
  const singleColLower =
    !hasLowerComments &&
    Boolean(standingsSection) &&
    !venueSection &&
    !officialSection &&
    tableHeight - otherLegsHeight > 280;

  return (
    <div className="bw-match-page pt-2">
      <MatchHero
        view={view}
        summary={summary}
        team={team}
        hall={hall}
        disciplineViews={disciplineViews}
        disciplineCount={disciplineCount}
        activeCode={activeCode}
        lastPoint={lastPoint}
        now={now}
        backTo={withSeasonParam(`/spielplan?team=${tie.teamId}`)}
        linkCopied={match.linkCopied}
        canEdit={canEdit}
        heroAction={!showDisciplines && !isBefore ? pdfButton : undefined}
        onShare={() => void match.share()}
        onSaveCalendar={match.saveCalendar}
        onLock={lock}
      />

      {match.message && (
        <div className="mt-5">
          <Note tone="good" isStatus>
            {match.message}
          </Note>
        </div>
      )}

      {guestToken &&
        (guest.isUnknown ? (
          <div className="mt-6">
            <Note tone="info" isStatus>
              Der Link wird geprüft. Dauert das länger, bitte die
              Internetverbindung prüfen.
            </Note>
          </div>
        ) : (
          <OpponentLineupPanel
            tie={tie}
            seasonId={seasonId}
            guestToken={guestToken}
            isValidToken={guest.isValid}
            existingGuestLineup={guest.lineup}
            disciplines={disciplines}
            onSubmitted={guest.setLineup}
          />
        ))}

      {canEdit && (
        <div className="mt-6">
          <CaptainToolbar
            tie={shownTie}
            filledLineupCount={captain.filledLineupCount}
            guestLinkActive={guest.isLinkActive}
            guestSubmitted={Boolean(guest.lineup)}
            onOpenLineupWizard={() => setDialog('lineup')}
            onOpenOpponentShare={() =>
              void captain
                .prepareGuestLink()
                .then((opened) => {
                  if (opened) setDialog('guest-link');
                })
            }
            onShareLiveLink={() => void match.share()}
            onResetMatch={captain.resetMatch}
            onUpdateTie={captain.updateTie}
            onExportJson={exportTiesJson}
            onImportJson={importTiesJson}
            onResetLocal={resetLocalOverrides}
          />
          <CaptainNotices
            report={captain.report}
            onOpenReport={() => match.setReportOpen(true)}
            syncErrorMode={match.syncErrorMode}
            onReenterPin={() => {
              lock();
              openPinModal(tie.teamId);
            }}
            isStillPlanned={captain.isStillPlanned}
            onGoLive={captain.goLive}
            lineupCheck={captain.lineupCheck}
            onSortLineup={captain.sortLineup}
          />
        </div>
      )}

      {/* Before a match (or open/cancelled), comments from turnier.de often explain changes */}
      {!isPlayed && !isLive && commentsSection}

      {/* Running courts at the top during a live match */}
      {isLive && runningViews.length > 0 && (
        <section className="bw-section" aria-labelledby="match-running-heading">
          <SectionHead id="match-running-heading" title="Auf dem Feld" />
          <RunningCourts
            views={runningViews}
            nameMode={nameMode}
            onEdit={canEdit ? setEditingCode : undefined}
          />
        </section>
      )}

      {/* The 8 (or 6) disciplines as flights over one aligned net */}
      {showDisciplines ? (
        <section
          className="bw-section"
          aria-labelledby="match-disciplines-heading"
        >
          <SectionHead
            id="match-disciplines-heading"
            title={
              isBefore && !captain.isStillPlanned
                ? 'Aufstellung'
                : `Alle ${disciplineCount} Spiele`
            }
            lead={
              canEdit
                ? 'Tippe auf ein Spiel, um Aufstellung oder Punkte einzutragen.'
                : guest.slots.size > 0
                  ? `${tie.opponentName} hat seine Aufstellung selbst eingetragen.`
                  : undefined
            }
            action={pdfButton}
          />
          <DisciplineList
            views={disciplineViews}
            isHomeBvm={tie.isHome}
            homeTeamName={view.homeName}
            guestTeamName={view.guestName}
            drawPrefix={`disc-${tie.id}`}
            lastPoint={lastPoint}
            editable={canEdit}
            opponentSlotsFromGuest={guest.slots}
            onEdit={canEdit ? setEditingCode : undefined}
            onHighlight={setActiveCode}
          />
        </section>
      ) : isBefore ? (
        <section
          className="bw-section"
          aria-labelledby="match-report-heading"
        >
          <SectionHead
            id="match-report-heading"
            title="Aufstellung"
            lead="Noch nicht bekannt. Sie steht hier, sobald ein Kapitän sie einträgt."
            action={pdfButton}
          />
        </section>
      ) : null}

      {/* Lower two-column band: balanced columns (<= 300 px difference at 1280 px) */}
      {(leftColumnBlocks.length > 0 || rightColumnBlocks.length > 0) && (
        <div
          className={`bw-section bw-match-lower ${
            singleColLower ||
            leftColumnBlocks.length === 0 ||
            rightColumnBlocks.length === 0
              ? 'is-single'
              : ''
          }`}
        >
          {leftColumnBlocks.length > 0 && (
            <div className="bw-match-lower-col">{leftColumnBlocks}</div>
          )}
          {rightColumnBlocks.length > 0 && (
            <div className="bw-match-lower-col">{rightColumnBlocks}</div>
          )}
        </div>
      )}

      {/* Very long comment threads sit full-width below so no column stays empty */}
      {(isPlayed || isLive) && commentsFullWidth && commentsSection}

      {/* Quiet captain unlock at the end for non-archived, non-guest visits */}
      {!canEdit && !isArchivedSeason && !guestToken && (
        <section className="bw-section" aria-label="Kapitän-Zugang">
          <div className="bw-match-captain-foot">
            <Button
              icon="captain"
              onClick={() => openPinModal(tie.teamId)}
            >
              Live-Eingabe
            </Button>
            <p className="bw-small">
              Für Mannschaftsführer zum Eintragen von Aufstellung und Spielstand.
            </p>
          </div>
        </section>
      )}

      {editingDiscipline && canEdit && (
        <CourtScorerDrawer
          key={editingDiscipline.code}
          discipline={editingDiscipline}
          homeTeamName={tie.homeTeamName}
          awayTeamName={tie.awayTeamName}
          isHomeBvm={tie.isHome}
          bvmTeam={team}
          allTeams={teams}
          rostersByTeamId={rostersByTeamId}
          isOfficialResult={captain.isOfficialResult}
          onSave={captain.saveGame}
          onClose={() => setEditingCode(null)}
        />
      )}

      {dialog === 'lineup' && canEdit && (
        <LineupWizardModal
          disciplines={disciplines}
          homeTeamName={tie.homeTeamName}
          awayTeamName={tie.awayTeamName}
          opponentName={tie.opponentName}
          isHomeBvm={tie.isHome}
          bvmTeam={team}
          allTeams={teams}
          rostersByTeamId={rostersByTeamId}
          opponentSlotsFromGuest={guest.slots}
          checkRules={captain.isLineupChecked}
          onSaveAll={captain.saveLineup}
          onClose={() => setDialog(null)}
        />
      )}

      {match.isReportOpen && (
        <MatchReportModal
          tie={shownTie}
          team={team}
          venue={match.venue}
          rostersByTeamId={rostersByTeamId}
          onClose={() => match.setReportOpen(false)}
        />
      )}

      {dialog === 'guest-link' && canEdit && guest.shareToken && (
        <OpponentLineupShareModal
          tie={tie}
          seasonId={seasonId}
          token={guest.shareToken}
          isWaiting={guest.isWaiting}
          guestLineup={guest.lineup}
          onClearGuestLineup={captain.clearOpponentNames}
          onRevokeToken={captain.revokeGuestLink}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
