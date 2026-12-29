import { useRef, useState, type ChangeEvent } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button } from '../../design/Button';
import '../../design/captain.css';
import { SelectField } from '../../design/Field';
import { Icon } from '../../design/Icon';
import { Note } from '../../design/States';
import { summarizeTie } from '../../domain/aggregation';
import { formatIsoDateForFilename } from '../../domain/timezone';
import {
  getDisciplineOrderForTie,
  type Tie,
  type TieStatus,
} from '../../types/domain';
import type { ImportResult } from '../../types/sync';
import { downloadFile } from '../../utils/downloadFile';
import { CaptainIcon } from './CaptainIcon';

interface CaptainToolbarProps {
  tie: Tie;
  filledLineupCount?: number;
  guestLinkActive?: boolean;
  guestSubmitted?: boolean;
  onOpenLineupWizard?: () => void;
  onOpenOpponentShare?: () => void;
  onShareLiveLink?: () => void;
  /** Returns `false` when resetting did not succeed. */
  onResetMatch?: () => Promise<boolean | void>;
  onUpdateTie: (next: Tie) => Promise<void>;
  onExportJson: () => string;
  onImportJson: (raw: string) => Promise<ImportResult>;
  onResetLocal: () => Promise<void>;
}

const STATUS_OPTIONS: readonly { value: TieStatus; label: string }[] = [
  { value: 'scheduled', label: 'Geplant' },
  { value: 'live', label: 'Live' },
  { value: 'completed', label: 'Beendet' },
];

const labelOf = (status: TieStatus) =>
  STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;

export function CaptainToolbar({
  tie,
  filledLineupCount = 0,
  guestLinkActive = false,
  guestSubmitted = false,
  onOpenLineupWizard,
  onOpenOpponentShare,
  onShareLiveLink,
  onResetMatch,
  onUpdateTie,
  onExportJson,
  onImportJson,
  onResetLocal,
}: CaptainToolbarProps) {
  const { adapterMode, pendingCount, syncStatus } = useLeagueData();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'match' | 'cache' | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const summary = summarizeTie(tie);
  const totalMatches = getDisciplineOrderForTie(tie).length;

  // The app never hides an official result or cancellation from turnier.de
  const isFixedByLeague =
    tie.syncSource === 'github-sync' &&
    (tie.status === 'completed' || tie.status === 'cancelled');

  const refuseChange = () =>
    setMessage({
      type: 'err',
      text: 'Status und Wertung kommen von turnier.de. Sie lassen sich hier nicht ändern.',
    });

  const handleStatusChange = async (nextStatus: TieStatus) => {
    if (nextStatus === tie.status) return;
    if (isFixedByLeague) {
      refuseChange();
      return;
    }
    if (
      nextStatus === 'completed' &&
      !tie.tieWalkover &&
      summary.decidedDisciplines < totalMatches
    ) {
      setConfirmComplete(true);
      return;
    }
    setConfirmComplete(false);
    await onUpdateTie({ ...tie, status: nextStatus });
    setMessage({
      type: 'ok',
      text: `Status auf „${labelOf(nextStatus)}“ gesetzt.`,
    });
  };

  const handleTieWalkover = async (
    value: 'none' | 'home_walkover_win' | 'away_walkover_win',
  ) => {
    if (isFixedByLeague) {
      refuseChange();
      return;
    }
    if (value === 'none') {
      const regular: Tie = { ...tie, tieWalkover: null };
      const hasStarted = tie.disciplines.some(
        (d) => d.sets.length > 0 || d.outcome !== 'pending',
      );
      const status: TieStatus =
        tie.officialHeadlineScore ||
        summarizeTie(regular).decidedDisciplines === totalMatches
          ? 'completed'
          : hasStarted
            ? 'live'
            : 'scheduled';
      await onUpdateTie({ ...regular, status });
      setMessage({
        type: 'ok',
        text: `„Kampflos“ zurückgenommen. Der Status ist jetzt „${labelOf(status)}“.`,
      });
      return;
    }
    await onUpdateTie({
      ...tie,
      tieWalkover: value,
      status: 'completed',
    });
    setMessage({
      type: 'ok',
      text:
        value === 'home_walkover_win'
          ? `Gesamtspiel kampflos für Heim (${totalMatches}:0) gewertet.`
          : `Gesamtspiel kampflos für Gast (0:${totalMatches}) gewertet.`,
    });
  };

  const handleExport = () => {
    downloadFile(
      new Blob([onExportJson()], { type: 'application/json' }),
      `ties_${formatIsoDateForFilename(new Date().toISOString())}.json`,
    );
    setMessage({ type: 'ok', text: 'JSON-Backup: Download gestartet.' });
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const text = await file.text();
    const result = await onImportJson(text);
    if (result.ok) {
      setMessage({
        type: 'ok',
        text: `${result.importedCount} Begegnung(en) importiert (${result.skippedCount} übersprungen).`,
      });
    } else {
      setMessage({
        type: 'err',
        text: result.error ?? 'Import fehlgeschlagen.',
      });
    }
  };

  const executeResetMatch = async () => {
    if (!onResetMatch) return;
    setConfirmAction(null);
    const isOnline = adapterMode === 'firebase';
    const didReset = await onResetMatch();
    if (didReset !== false) {
      setConfirmComplete(false);
      setMessage({
        type: 'ok',
        text: 'Eingaben gelöscht. Es gilt wieder der Stand von turnier.de.',
      });
    } else {
      setMessage({
        type: 'err',
        text: `Zurücksetzen nicht möglich. Die Eingaben sind noch da.${isOnline ? ' Bitte die Team-PIN prüfen.' : ''}`,
      });
    }
  };

  const executeResetLocal = async () => {
    setConfirmAction(null);
    await onResetLocal();
    setMessage({
      type: 'ok',
      text:
        adapterMode === 'firebase'
          ? 'Browser-Cache geleert.'
          : 'Lokale Änderungen gelöscht.',
    });
  };

  const isOnline = adapterMode === 'firebase';
  const resetMatchPrompt = `Alle Eingaben zu dieser Begegnung${isOnline ? ' auf allen Geräten' : ''} löschen? Spielstände, Namen, Gegner-Link und Unterschriften werden entfernt. Danach gilt wieder der Stand von turnier.de.`;
  const unsentNotice =
    pendingCount > 0
      ? ` Achtung: Noch nicht gesendete Eingaben gehen dabei verloren (Anzahl: ${pendingCount}).`
      : '';
  const resetCachePrompt = isOnline
    ? `Nur den lokalen Browser-Cache leeren? Cloud-Spielstände bleiben erhalten und werden neu geladen.${unsentNotice}`
    : 'Achtung (Lokal-Modus): Alle lokal gespeicherten Spielstände und Gegner-Aufstellungen in diesem Browser werden unwiderruflich gelöscht. Vorher bei Bedarf mit „Export JSON“ sichern. Fortfahren?';

  // Highlight the single most useful next action for the captain right now
  const shouldStartLive =
    !isFixedByLeague &&
    tie.status === 'scheduled' &&
    filledLineupCount === totalMatches;
  const shouldFinishTie =
    !isFixedByLeague &&
    tie.status === 'live' &&
    !tie.tieWalkover &&
    summary.decidedDisciplines === totalMatches;
  const lineupIsPrimary =
    !shouldStartLive &&
    !shouldFinishTie &&
    tie.status !== 'completed' &&
    Boolean(onOpenLineupWizard);

  const showOfflineQueue = syncStatus === 'offline_queued' && pendingCount > 0;

  return (
    <section className="bw-cap-bar" aria-label="Kapitän-Steuerung">
      {showOfflineQueue && (
        <Note tone="warning" isStatus>
          {pendingCount === 1
            ? 'Kein Internet: 1 Eintrag wartet hier und wird später gesendet.'
            : `Kein Internet: ${pendingCount} Einträge warten hier und werden später gesendet.`}
        </Note>
      )}

      <div className="bw-cap-bar-head">
        <div className="bw-cap-bar-title">
          <h2 className="bw-lead">Kapitän</h2>
          <span className="bw-small">
            Aufstellung {filledLineupCount} von {totalMatches}
          </span>
        </div>

        <div
          className="bw-cap-status"
          role="group"
          aria-label="Begegnungsstatus"
        >
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={tie.status === opt.value}
              onClick={() => void handleStatusChange(opt.value)}
              className={`bw-cap-status-btn ${opt.value === 'live' ? 'is-live' : ''}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary next action largest; everything else quiet */}
      <div className="bw-cap-actions">
        {shouldFinishTie ? (
          <Button
            kind="main"
            icon="check"
            className="bw-cap-action-primary"
            onClick={() => void handleStatusChange('completed')}
          >
            Begegnung beenden
          </Button>
        ) : shouldStartLive ? (
          <Button
            kind="main"
            icon="live"
            className="bw-cap-action-primary"
            onClick={() => void handleStatusChange('live')}
          >
            Begegnung starten (Live)
          </Button>
        ) : onOpenLineupWizard ? (
          <button
            type="button"
            onClick={onOpenLineupWizard}
            className={`bw-btn ${lineupIsPrimary ? 'bw-btn-main' : 'bw-btn-plain'} bw-cap-action-primary has-pill`}
          >
            <span className="inline-flex items-center gap-2">
              <Icon name="teams" size={20} />
              <span>Aufstellung (alle {totalMatches} Spiele)</span>
            </span>
            <span className="bw-cap-pill">
              {filledLineupCount} von {totalMatches}
            </span>
          </button>
        ) : null}

        <div className="bw-cap-action-secondary">
          {(shouldFinishTie || shouldStartLive) && onOpenLineupWizard && (
            <button
              type="button"
              onClick={onOpenLineupWizard}
              className="bw-btn bw-btn-plain"
            >
              <span className="inline-flex items-center gap-2">
                <Icon name="teams" size={20} />
                <span>Aufstellung</span>
              </span>
              <span className="bw-cap-pill">
                {filledLineupCount}/{totalMatches}
              </span>
            </button>
          )}

          {onOpenOpponentShare && (
            <button
              type="button"
              onClick={onOpenOpponentShare}
              className="bw-btn bw-btn-plain"
            >
              <span className="inline-flex items-center gap-2">
                <Icon name="share" size={20} />
                <span>Gegner-Link</span>
              </span>
              {guestLinkActive && (
                <span className={`bw-cap-pill ${guestSubmitted ? 'is-good' : ''}`}>
                  {guestSubmitted ? 'Eingegangen' : 'Aktiv'}
                </span>
              )}
            </button>
          )}

          {onShareLiveLink && (
            <Button icon="live" onClick={onShareLiveLink}>
              Live-Link teilen
            </Button>
          )}
        </div>
      </div>

      {confirmComplete && (
        <div role="alert">
          <Note tone="warning">
            <p className="bw-cap-wrap">
              Erst {summary.decidedDisciplines} von {totalMatches} Disziplinen
              sind entschieden. Trotzdem als <strong>Beendet</strong> markieren?
            </p>
            <div className="bw-cap-confirm-actions">
              <Button
                kind="main"
                onClick={async () => {
                  setConfirmComplete(false);
                  await onUpdateTie({ ...tie, status: 'completed' });
                  setMessage({
                    type: 'ok',
                    text: 'Begegnung als „Beendet“ markiert.',
                  });
                }}
              >
                Ja, beenden
              </Button>
              <Button onClick={() => setConfirmComplete(false)}>
                Abbrechen
              </Button>
            </div>
          </Note>
        </div>
      )}

      {message && (
        <Note tone={message.type === 'ok' ? 'good' : 'bad'} isStatus>
          <span className="bw-cap-wrap">{message.text}</span>
        </Note>
      )}

      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          aria-expanded={showAdvanced}
          className="bw-btn bw-btn-quiet bw-cap-more-toggle"
        >
          <span>Weitere Optionen</span>
          <Icon
            name="down"
            size={18}
            className={showAdvanced ? 'rotate-180' : undefined}
          />
        </button>

        {showAdvanced && (
          <div className="bw-cap-more-panel mt-3">
            <div className="bw-cap-more-grid">
              <SelectField
                id="tie-walkover-select"
                label="Gesamtspiel Sonderwertung"
                className="bw-cap-more-select"
                value={tie.tieWalkover ?? 'none'}
                onChange={(event) =>
                  void handleTieWalkover(
                    event.target.value as
                      | 'none'
                      | 'home_walkover_win'
                      | 'away_walkover_win',
                  )
                }
              >
                <option value="none">Gesamtspiel: Regulär</option>
                <option value="home_walkover_win">
                  Kampflos für Heim ({totalMatches}:0)
                </option>
                <option value="away_walkover_win">
                  Kampflos für Gast (0:{totalMatches})
                </option>
              </SelectField>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button icon="download" onClick={handleExport}>
                Export JSON
              </Button>

              <button
                type="button"
                className="bw-btn bw-btn-plain"
                onClick={() => fileInputRef.current?.click()}
              >
                <CaptainIcon name="upload" size={20} />
                <span>Import JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(event) => void handleImportFile(event)}
              />

              {onResetMatch && (
                <button
                  type="button"
                  onClick={() => setConfirmAction('match')}
                  className="bw-btn bw-btn-danger"
                >
                  <CaptainIcon name="reset" size={20} />
                  <span>Begegnung zurücksetzen</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setConfirmAction('cache')}
                className="bw-btn bw-btn-plain"
              >
                <CaptainIcon name="trash" size={20} />
                <span>Browser-Cache leeren</span>
              </button>
            </div>

            {confirmAction && (
              <div role="alert">
                <Note tone="bad">
                  <p className="bw-cap-wrap">
                    {confirmAction === 'match'
                      ? resetMatchPrompt
                      : resetCachePrompt}
                  </p>
                  <div className="bw-cap-confirm-actions">
                    <Button
                      kind="main"
                      onClick={() =>
                        void (confirmAction === 'match'
                          ? executeResetMatch()
                          : executeResetLocal())
                      }
                    >
                      {confirmAction === 'match'
                        ? 'Ja, Eingaben löschen'
                        : 'Ja, Cache leeren'}
                    </Button>
                    <Button onClick={() => setConfirmAction(null)}>
                      Abbrechen
                    </Button>
                  </div>
                </Note>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
