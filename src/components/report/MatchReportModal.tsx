import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from '../../design/Button';
import { Dialog } from '../../design/Dialog';
import { expandHallName, glueNumber } from '../../design/format';
import { Icon } from '../../design/Icon';
import '../../design/report.css';
import { Score } from '../../design/Score';
import { Note } from '../../design/States';
import {
  buildIncidentText,
  buildReportContent,
  fingerprintReport,
  isSameReport,
  listMissingFields,
  reportLabel,
  type ReportDetails,
  type SignatureSlot,
} from '../../domain/matchReport';
import type { Signature } from '../../domain/signature';
import { formatGermanTimestamp } from '../../domain/timezone';
import { createReportFile } from '../../services/report/createReportFile';
import {
  loadReport,
  reportStorageKey,
  saveReport,
  type StoredReport,
} from '../../services/report/reportStorage';
import type { Team, TeamRoster, Tie, Venue } from '../../types/domain';
import { downloadFile } from '../../utils/downloadFile';
import type { InkSignature } from './ink';
import { SignaturePreview } from './SignaturePreview';
import { SignatureScreen } from './SignatureScreen';

interface MatchReportModalProps {
  tie: Tie;
  team?: Team;
  venue?: Venue;
  rostersByTeamId: Map<string, TeamRoster>;
  onClose: () => void;
}

const isProtestSlot = (slot: SignatureSlot) =>
  slot === 'protestHome' || slot === 'protestAway';

function removeSlot<T extends Partial<Record<SignatureSlot, Signature>>>(
  signatures: T,
  slot: SignatureSlot,
): T {
  const rest = { ...signatures };
  delete rest[slot];
  return rest;
}

/** `true` when this device can hand a PDF to WhatsApp, e-mail and other apps */
function canShareFiles(): boolean {
  const probe = new File([''], 'x.pdf', { type: 'application/pdf' });
  return Boolean(navigator.canShare?.({ files: [probe] }));
}

function PenIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      className="shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 20h16M5.5 16.5l1-4 9-9 3 3-9 9z" />
    </svg>
  );
}

function Disclosure({
  title,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = useId();
  return (
    <div className="bw-disclosure">
      <button
        type="button"
        className="bw-disclosure-btn"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <span>{title}</span>
        <Icon name="down" size={18} />
      </button>
      {isOpen && (
        <div id={panelId} className="bw-disclosure-body">
          {children}
        </div>
      )}
    </div>
  );
}

type ReportStep = 'check' | 'home' | 'guest' | 'pdf' | 'changed';

/**
 * Match report for the captain: check the report and remarks, let both captains
 * sign on this device, then save or share the official form as a PDF.
 */
export function MatchReportModal({
  tie,
  team,
  venue,
  rostersByTeamId,
  onClose,
}: MatchReportModalProps) {
  const topAnchorRef = useRef<HTMLDivElement>(null);
  const [report, setReport] = useState(() => loadReport(tie.id));
  const [checked, setChecked] = useState(
    () => loadReport(tie.id).signed !== null,
  );
  const [showDetailsAfterCheck, setShowDetailsAfterCheck] = useState(false);
  const [showRows, setShowRows] = useState(false);
  const [showPlayOrder, setShowPlayOrder] = useState(false);
  const [showProtest, setShowProtest] = useState(
    () => loadReport(tie.id).details.protestReason !== '',
  );
  const [signingSlot, setSigningSlot] = useState<SignatureSlot | null>(null);
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const isUnsaved = useRef(false);

  // The same report can be open in a second window of this browser
  useEffect(() => {
    const takeOver = (event: StorageEvent) => {
      if (event.key === reportStorageKey(tie.id)) {
        const next = loadReport(tie.id);
        setReport(next);
        if (next.signed !== null) setChecked(true);
      }
    };
    window.addEventListener('storage', takeOver);
    return () => window.removeEventListener('storage', takeOver);
  }, [tie.id]);

  // Sharing works only right after a tap. So the PDF library must be there
  // before the tap, and not start to load after it.
  useEffect(() => {
    void import('jspdf').catch(() => {});
  }, []);

  const { details, signed, protestSignatures } = report;
  const isProtestSigned = Object.keys(protestSignatures).length > 0;
  const currentContent = useMemo(
    () =>
      buildReportContent({
        tie,
        team,
        venue,
        rosters: rostersByTeamId.values(),
        details,
      }),
    [tie, team, venue, rostersByTeamId, details],
  );
  const content = signed?.content ?? currentContent;
  const changedAfterSigning =
    signed !== null && !isSameReport(signed.content, currentContent);
  const takesPlace = tie.status !== 'cancelled' && !tie.tieWalkover;
  // An official total can be there without the single matches
  const openMatches = content.rows.filter((row) => row.matches === null).length;
  const hasOpenMatches =
    openMatches > 0 &&
    (openMatches < content.rows.length || content.winner === null);
  const missingFields = listMissingFields(content);

  const hasHomeSig = Boolean(signed?.signatures.home);
  const hasAwaySig = Boolean(signed?.signatures.away);
  const isChecked = checked || hasHomeSig || hasAwaySig;

  const nextStep: ReportStep = changedAfterSigning
    ? 'changed'
    : !takesPlace
      ? 'pdf'
      : !isChecked
        ? 'check'
        : !hasHomeSig
          ? 'home'
          : !hasAwaySig
            ? 'guest'
            : 'pdf';

  const scrollDialogTop = () => {
    const body = topAnchorRef.current?.closest('.bw-dialog-body');
    if (body) body.scrollTop = 0;
  };

  // Changes the stored version: a second window can have signed in the meantime
  const update = (change: (latest: StoredReport) => StoredReport) => {
    const next = change(isUnsaved.current ? report : loadReport(tie.id));
    const isSaved = saveReport(tie.id, next);
    isUnsaved.current = !isSaved;
    setReport(next);
    setMessage(
      isSaved
        ? null
        : 'Dieser Browser speichert nichts. Bitte das PDF sofort herunterladen.',
    );
  };

  const updateDetails = (change: Partial<ReportDetails>) =>
    update((latest) => {
      const isProtest = 'protestReason' in change || 'protestTime' in change;
      const isFixed =
        latest.signed !== null ||
        (isProtest && Object.keys(latest.protestSignatures).length > 0);
      if (isFixed) return latest;
      return { ...latest, details: { ...latest.details, ...change } };
    });

  const addSignature = async (slot: SignatureSlot, signature: InkSignature) => {
    setSigningSlot(null);
    if (isProtestSlot(slot)) {
      update((latest) => ({
        ...latest,
        protestSignatures: { ...latest.protestSignatures, [slot]: signature },
      }));
      return;
    }
    setChecked(true);
    setShowDetailsAfterCheck(false);
    const fingerprint = await fingerprintReport(content);
    update((latest) => {
      // Never put a signature under a version that was not on this screen
      if (latest.signed && !isSameReport(latest.signed.content, content)) {
        return latest;
      }
      const signatures = { ...latest.signed?.signatures, [slot]: signature };
      return { ...latest, signed: { content, fingerprint, signatures } };
    });
    window.requestAnimationFrame(scrollDialogTop);
  };

  const removeSignature = (slot: SignatureSlot) => {
    const { side, teamName } = signerOf(slot);
    if (!window.confirm(`Unterschrift ${side} (${teamName}) löschen?`)) return;
    update((latest) => {
      const signatures = removeSlot(latest.signed?.signatures ?? {}, slot);
      return {
        ...latest,
        protestSignatures: removeSlot(latest.protestSignatures, slot),
        signed:
          latest.signed && Object.keys(signatures).length > 0
            ? { ...latest.signed, signatures }
            : null,
      };
    });
  };

  const takeNewData = () => {
    const isSure = window.confirm(
      'Die Unterschriften zum Spielbericht werden gelöscht. Beide Mannschaftsführer müssen neu unterschreiben. Fortfahren?',
    );
    if (isSure) {
      setChecked(false);
      setShowDetailsAfterCheck(false);
      update((latest) => ({ ...latest, signed: null }));
      window.requestAnimationFrame(scrollDialogTop);
    }
  };

  const confirmChecked = () => {
    setChecked(true);
    setShowDetailsAfterCheck(false);
    window.requestAnimationFrame(scrollDialogTop);
  };

  const exportPdf = async (action: 'download' | 'share') => {
    setBusy(action);
    setMessage(null);
    try {
      const file = await createReportFile(tie, content, report);
      if (action === 'share') {
        await navigator.share({ files: [file], title: file.name });
      } else {
        downloadFile(file, file.name);
        setMessage(`Download gestartet: ${file.name}`);
      }
    } catch (error) {
      // "AbortError": the user closed the share menu
      if ((error as Error | null)?.name !== 'AbortError') {
        setMessage(
          action === 'share'
            ? 'Teilen ist hier nicht möglich. Bitte das PDF herunterladen.'
            : 'Das PDF konnte nicht erstellt werden. Bitte mit Internet noch einmal versuchen.',
        );
      }
    } finally {
      setBusy(null);
    }
  };

  const signerOf = (slot: SignatureSlot) =>
    slot === 'home' || slot === 'protestHome'
      ? {
          side: 'Heim',
          teamName: content.homeTeam,
          role: 'Mannschaftsführer Heimmannschaft',
        }
      : {
          side: 'Gast',
          teamName: content.awayTeam,
          role: 'Mannschaftsführer Gastmannschaft',
        };

  const resultText = content.totals.matches
    ? content.totals.matches.join(' : ')
    : '– : –';
  const winnerText =
    content.winner === 'draw'
      ? 'Unentschieden'
      : content.winner
        ? `Sieger: ${content.winner === 'home' ? content.homeTeam : content.awayTeam}`
        : 'Noch kein Endergebnis';

  const homeStrength =
    content.winner === 'home'
      ? 'is-winner'
      : content.winner === 'away'
        ? 'is-loser'
        : '';
  const awayStrength =
    content.winner === 'away'
      ? 'is-winner'
      : content.winner === 'home'
        ? 'is-loser'
        : '';

  const renderSignatureCard = (slot: SignatureSlot) => {
    const { side, teamName } = signerOf(slot);
    const protest = isProtestSlot(slot);
    const signature = { ...signed?.signatures, ...protestSignatures }[slot] as
      | InkSignature
      | undefined;
    const isNext =
      !protest &&
      ((slot === 'home' && nextStep === 'home') ||
        (slot === 'away' && nextStep === 'guest'));

    const signLabel = signature
      ? 'Neu'
      : protest
        ? `Protest ${side} unterschreiben`
        : `${side} unterschreiben`;

    return (
      <div
        key={slot}
        className={`bw-sign-card ${isNext ? 'is-next' : ''}`}
      >
        <div className="bw-sign-head">
          <div className="min-w-0">
            <div className="bw-sign-side">{side}</div>
            <div className="bw-sign-team">{glueNumber(teamName)}</div>
          </div>
          {signature && (
            <span className="bw-sign-time">
              {formatGermanTimestamp(signature.signedAt)}
            </span>
          )}
        </div>

        {signature ? (
          <div className="bw-sign-done-body">
            <div className="bw-sign-paper">
              <SignaturePreview
                signature={signature}
                label={`Unterschrift ${teamName}`}
              />
            </div>
            <div className="bw-sign-actions">
              <button
                type="button"
                disabled={changedAfterSigning && !protest}
                onClick={() => setSigningSlot(slot)}
                className="bw-btn bw-btn-plain"
              >
                <PenIcon />
                <span>{signLabel}</span>
                <span className="sr-only">
                  {protest
                    ? ` unterschreiben (Protest ${side})`
                    : ` unterschreiben (${side})`}
                </span>
              </button>
              <IconButton
                icon="close"
                label={
                  protest
                    ? `Unterschrift Protest ${side} löschen`
                    : `Unterschrift ${side} löschen`
                }
                onClick={() => removeSignature(slot)}
              />
            </div>
          </div>
        ) : (
          <div className="bw-sign-actions">
            <button
              type="button"
              disabled={changedAfterSigning && !protest}
              onClick={() => setSigningSlot(slot)}
              className={`bw-btn ${
                isNext ? 'bw-btn-main bw-btn-tall' : 'bw-btn-plain'
              }`}
            >
              <PenIcon />
              <span>{signLabel}</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const canShare = canShareFiles();
  const isPdfNext = nextStep === 'pdf';
  const showSignaturesFirst =
    takesPlace &&
    (nextStep === 'home' || nextStep === 'guest' || nextStep === 'pdf');

  const detailsFields = (
    <fieldset disabled={signed !== null} className="bw-report-fields">
      <div className="bw-field">
        <div className="bw-report-field-bar">
          <label htmlFor="report-incidents" className="bw-label">
            Besondere Vorkommnisse
          </label>
          {details.incidents !== null && !signed && (
            <Button
              kind="quiet"
              onClick={() => updateDetails({ incidents: null })}
            >
              Text der App nehmen
            </Button>
          )}
        </div>
        <textarea
          id="report-incidents"
          rows={3}
          value={
            signed?.content.incidents ?? buildIncidentText(tie, team, details)
          }
          onChange={(event) =>
            updateDetails({
              incidents: event.target.value,
              knownIncidents: buildIncidentText(tie, team),
            })
          }
          placeholder="z. B. Aufgabe, Verletzung, später Beginn"
          className="bw-input bw-textarea"
        />
      </div>

      <div className="bw-field">
        <label htmlFor="report-substitutes" className="bw-label">
          Ersatzspieler (eingesetzt oder vorgesehen)
        </label>
        <input
          id="report-substitutes"
          type="text"
          value={details.substitutes}
          onChange={(event) =>
            updateDetails({ substitutes: event.target.value })
          }
          placeholder="z. B. Max Muster (Heim)"
          className="bw-input"
        />
      </div>

      <div>
        <Disclosure
          title={`Einzelergebnisse im Bericht (${content.rows.length})`}
          isOpen={showRows}
          onToggle={() => setShowRows((open) => !open)}
        >
          <ol className="bw-report-check-list">
            {content.rows.map((row) => (
              <li key={row.code} className="bw-report-check-row">
                <div className="bw-report-check-top">
                  <span className="bw-report-check-code">{row.label}</span>
                  <span className="bw-report-check-sets">
                    {row.sets.length > 0
                      ? row.sets.map((set, index) => (
                          <span key={index}>
                            <Score
                              home={set.home}
                              guest={set.away}
                              size="s"
                            />
                            {set.credited ? '*' : ''}
                          </span>
                        ))
                      : '–'}
                  </span>
                </div>
                <span className="bw-report-check-names">
                  {row.home.filter(Boolean).join(' / ') || '–'}
                  {' – '}
                  {row.away.filter(Boolean).join(' / ') || '–'}
                </span>
              </li>
            ))}
          </ol>
        </Disclosure>

        <Disclosure
          title="Spielfolge (optional)"
          isOpen={showPlayOrder}
          onToggle={() => setShowPlayOrder((open) => !open)}
        >
          <div className="bw-playorder-grid">
            {content.rows.map(({ code }) => (
              <label key={code} className="bw-playorder-cell">
                <span>{reportLabel(code)}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  value={details.playOrder[code] ?? ''}
                  onChange={(event) =>
                    updateDetails({
                      playOrder: {
                        ...details.playOrder,
                        [code]: event.target.value.replace(/\D/g, ''),
                      },
                    })
                  }
                  className="bw-input"
                />
              </label>
            ))}
          </div>
        </Disclosure>

        <Disclosure
          title="Protestvorbehalt (nur bei einem Protest)"
          isOpen={showProtest}
          onToggle={() => setShowProtest((open) => !open)}
        >
          <fieldset disabled={isProtestSigned} className="bw-protest-grid">
            <div className="bw-field">
              <label htmlFor="report-protest-reason" className="bw-label">
                Protestgrund
              </label>
              <input
                id="report-protest-reason"
                type="text"
                value={details.protestReason}
                onChange={(event) =>
                  updateDetails({ protestReason: event.target.value })
                }
                className="bw-input"
              />
            </div>
            <div className="bw-field">
              <label htmlFor="report-protest-time" className="bw-label">
                Uhrzeit
              </label>
              <input
                id="report-protest-time"
                type="time"
                value={details.protestTime}
                onChange={(event) =>
                  updateDetails({ protestTime: event.target.value })
                }
                className="bw-input"
              />
            </div>
          </fieldset>
        </Disclosure>
      </div>
    </fieldset>
  );

  const signaturesSection = (
    <section
      aria-labelledby="report-signatures-title"
      className="bw-report-section"
    >
      <div>
        <h3 id="report-signatures-title" className="bw-report-section-title">
          Unterschriften
        </h3>
        <p className="bw-small mt-1">
          Beide Mannschaftsführer unterschreiben nacheinander auf diesem Handy.
          Die Unterschriften bleiben nur auf diesem Gerät und im PDF.
        </p>
      </div>

      <div
        className={`bw-sign-grid ${
          nextStep === 'home' || nextStep === 'guest' ? '' : 'is-pair'
        }`}
      >
        {renderSignatureCard('home')}
        {renderSignatureCard('away')}
      </div>

      {content.protestReason && (
        <div className="bw-report-section">
          <h4 className="font-semibold">Unterschriften zum Protestvorbehalt</h4>
          <div className="bw-sign-grid is-pair">
            {renderSignatureCard('protestHome')}
            {renderSignatureCard('protestAway')}
          </div>
          {!signed && (
            <p className="bw-small">
              {isProtestSigned
                ? 'Grund und Uhrzeit des Protests sind jetzt fest. Zum Ändern zuerst diese Unterschriften löschen.'
                : 'Bitte sofort unterschreiben. Fest sind danach nur Grund und Uhrzeit, die Ergebnisse bleiben offen.'}
            </p>
          )}
        </div>
      )}

      {signed && !changedAfterSigning && (
        <p className="bw-small">
          Die Angaben oben sind jetzt fest. Zum Ändern zuerst die Unterschriften
          löschen.
        </p>
      )}
    </section>
  );

  const footer = (
    <div className="bw-report-foot">
      {message && (
        <p role="status" className="bw-report-status">
          {message}
        </p>
      )}
      <div className="bw-report-foot-actions">
        {nextStep === 'check' && (
          <Button
            kind="main"
            icon="check"
            className="bw-btn-tall"
            onClick={confirmChecked}
          >
            Angaben geprüft
          </Button>
        )}
        <Button
          kind={isPdfNext ? 'main' : 'plain'}
          icon="download"
          disabled={busy !== null}
          className={isPdfNext ? 'bw-btn-tall' : undefined}
          onClick={() => void exportPdf('download')}
        >
          {busy === 'download' ? 'PDF wird erstellt …' : 'PDF herunterladen'}
        </Button>
        {canShare && (
          <Button
            kind="plain"
            icon="share"
            disabled={busy !== null}
            className={isPdfNext ? 'bw-btn-tall' : undefined}
            onClick={() => void exportPdf('share')}
          >
            {busy === 'share' ? 'Moment …' : 'PDF teilen'}
          </Button>
        )}
      </div>
    </div>
  );

  const steps: readonly {
    id: 'check' | 'home' | 'guest' | 'pdf';
    label: string;
    done: boolean;
  }[] = [
    { id: 'check', label: '1. Prüfen', done: isChecked && !changedAfterSigning },
    { id: 'home', label: '2. Heim', done: hasHomeSig && !changedAfterSigning },
    { id: 'guest', label: '3. Gast', done: hasAwaySig && !changedAfterSigning },
    { id: 'pdf', label: '4. PDF', done: false },
  ];

  return (
    <>
      <Dialog
        isOpen
        isWide
        title="Spielbericht"
        onClose={onClose}
        footer={footer}
      >
        <div ref={topAnchorRef} className="bw-report-head">
          <div className="bw-report-teams">
            <span className={`bw-report-team ${homeStrength}`}>
              {glueNumber(content.homeTeam)}
            </span>
            <div className="bw-report-score">
              {content.totals.matches ? (
                <Score
                  home={content.totals.matches[0]}
                  guest={content.totals.matches[1]}
                  size="l"
                />
              ) : (
                <span className="bw-score bw-score-l">– : –</span>
              )}
            </div>
            <span className={`bw-report-team is-guest ${awayStrength}`}>
              {glueNumber(content.awayTeam)}
            </span>
          </div>

          <div className="bw-report-meta">
            <span className="bw-report-verdict">{winnerText}</span>
            <span>{content.date}</span>
          </div>

          {content.totals.sets && content.totals.points && (
            <div className="bw-report-totals">
              <span>
                Sätze{' '}
                <Score
                  home={content.totals.sets[0]}
                  guest={content.totals.sets[1]}
                  size="s"
                />
              </span>
              <span>
                Punkte{' '}
                <Score
                  home={content.totals.points[0]}
                  guest={content.totals.points[1]}
                  size="s"
                />
              </span>
            </div>
          )}
        </div>

        {takesPlace && (
          <ol className="bw-report-steps" aria-label="Ablauf Spielbericht">
            {steps.map((step) => {
              const isNow = nextStep === step.id;
              return (
                <li
                  key={step.id}
                  aria-current={isNow ? 'step' : undefined}
                  className={`bw-report-step ${
                    isNow ? 'is-now' : step.done ? 'is-done' : ''
                  }`}
                >
                  <span>{step.label}</span>
                </li>
              );
            })}
          </ol>
        )}

        <div className="bw-report-body">
          {!takesPlace && (
            <Note tone="warning">
              Dieses Spiel findet nicht statt. Dafür wird kein Spielbericht
              ausgefüllt (SpO § 46).
            </Note>
          )}

          {takesPlace && (hasOpenMatches || missingFields.length > 0) && (
            <Note tone="warning">
              {hasOpenMatches &&
                (openMatches === 1
                  ? 'Ein Spiel hat noch kein Ergebnis. '
                  : `${openMatches} Spiele haben noch kein Ergebnis. `)}
              {missingFields.length > 0 &&
                `Es fehlt noch: ${missingFields.join(', ')}. `}
              Erst unterschreiben, wenn alles eingetragen ist.
            </Note>
          )}

          {changedAfterSigning && (
            <div role="alert" className="bw-note bw-note-bad">
              <Icon name="warning" size={20} />
              <div className="min-w-0 flex-1 space-y-3">
                <p>
                  <strong>Nach der Unterschrift geändert:</strong> Das Spiel hat
                  jetzt andere Daten. Dieser Bericht zeigt weiter die
                  unterschriebene Fassung.
                </p>
                <Button
                  kind="main"
                  className="bw-btn-tall w-full"
                  onClick={takeNewData}
                >
                  Neue Daten übernehmen (Unterschriften löschen)
                </Button>
              </div>
            </div>
          )}

          {showSignaturesFirst ? (
            <>
              {signaturesSection}
              <Disclosure
                title={
                  signed
                    ? 'Angaben & Bemerkungen anzeigen'
                    : 'Angaben & Bemerkungen bearbeiten'
                }
                isOpen={showDetailsAfterCheck}
                onToggle={() => setShowDetailsAfterCheck((open) => !open)}
              >
                {content.venue && (
                  <p className="bw-small mb-3">{expandHallName(content.venue)}</p>
                )}
                {detailsFields}
              </Disclosure>
            </>
          ) : (
            <>
              <section
                aria-labelledby="report-check-title"
                className="bw-report-section"
              >
                <div className="bw-report-section-head">
                  <h3 id="report-check-title" className="bw-report-section-title">
                    Angaben prüfen
                  </h3>
                  {content.venue && (
                    <span className="bw-small">{expandHallName(content.venue)}</span>
                  )}
                </div>
                {detailsFields}
              </section>
              {signaturesSection}
            </>
          )}
        </div>
      </Dialog>

      {signingSlot && (
        <SignatureScreen
          role={signerOf(signingSlot).role}
          teamName={signerOf(signingSlot).teamName}
          summary={
            isProtestSlot(signingSlot)
              ? `Protestvorbehalt ${content.protestTime}: ${content.protestReason}`
              : `${content.homeTeam} – ${content.awayTeam}, ${resultText} · Die Richtigkeit wird bescheinigt.`
          }
          onCancel={() => setSigningSlot(null)}
          onDone={(signature) => void addSignature(signingSlot, signature)}
        />
      )}
    </>
  );
}
