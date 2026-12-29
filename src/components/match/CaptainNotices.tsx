import { Button } from '../../design/Button';
import { Note } from '../../design/States';
import type { AdapterMode } from '../../types/sync';
import type { LineupValidationResult } from '../../utils/lineupRules';

interface CaptainNoticesProps {
  report: 'open' | 'signed' | 'changed' | null;
  onOpenReport: () => void;
  syncErrorMode: AdapterMode | null;
  onReenterPin: () => void;
  isStillPlanned: boolean;
  onGoLive: () => void;
  lineupCheck: LineupValidationResult | null;
  onSortLineup?: () => void;
}

/** Actionable reminders for an unlocked captain on the match page. */
export function CaptainNotices({
  report,
  onOpenReport,
  syncErrorMode,
  onReenterPin,
  isStillPlanned,
  onGoLive,
  lineupCheck,
  onSortLineup,
}: CaptainNoticesProps) {
  const hasLineupIssues =
    lineupCheck !== null &&
    (lineupCheck.errors.length > 0 || lineupCheck.warnings.length > 0);
  if (!report && !syncErrorMode && !isStillPlanned && !hasLineupIssues) {
    return null;
  }

  return (
    <div className="bw-match-notices">
      {report && (
        <Note tone={report === 'changed' ? 'warning' : 'good'} isStatus>
          <div className="bw-match-notice-body">
            <p className="min-w-0">
              {report === 'signed' ? (
                <>
                  <strong>Spielbericht unterschrieben.</strong> Das PDF kann
                  jetzt gespeichert oder geteilt werden.
                </>
              ) : report === 'changed' ? (
                <>
                  <strong>Nach der Unterschrift geändert.</strong> Der
                  unterschriebene Spielbericht hat noch die alten Daten. Bitte
                  prüfen und neu unterschreiben.
                </>
              ) : (
                <>
                  <strong>Alle Ergebnisse sind da.</strong> Spielbericht prüfen,
                  beide Mannschaftsführer unterschreiben lassen und als PDF
                  speichern.
                </>
              )}
            </p>
            <Button kind="main" onClick={onOpenReport}>
              Zum Spielbericht
            </Button>
          </div>
        </Note>
      )}

      {syncErrorMode && (
        <div role="alert">
          <Note tone="bad">
            <div className="bw-match-notice-body">
              <p className="min-w-0">
                {syncErrorMode === 'local' ? (
                  <>
                    <strong>Nicht gespeichert:</strong> Der Speicher dieses
                    Browsers ist voll oder gesperrt. Die Einträge gehen
                    verloren, wenn die Seite geschlossen wird.
                  </>
                ) : (
                  <>
                    <strong>Noch nicht gesendet:</strong> Die Einträge bleiben
                    auf diesem Gerät gespeichert. Sie werden automatisch
                    gesendet, sobald die richtige Team-PIN eingegeben ist.
                  </>
                )}
              </p>
              {syncErrorMode === 'firebase' && (
                <Button kind="main" onClick={onReenterPin}>
                  PIN neu eingeben
                </Button>
              )}
            </div>
          </Note>
        </div>
      )}

      {isStillPlanned && (
        <Note tone="warning" isStatus>
          <div className="bw-match-notice-body">
            <p className="min-w-0">
              Ergebnisse eingetragen, aber Status ist noch{' '}
              <strong>Geplant</strong>. Auf <strong>Live</strong> schalten,
              damit die Begegnung im Live-Bereich erscheint.
            </p>
            <Button kind="main" onClick={onGoLive}>
              Auf Live schalten
            </Button>
          </div>
        </Note>
      )}

      {hasLineupIssues && lineupCheck && (
        <div role="alert">
          <Note tone={lineupCheck.errors.length > 0 ? 'bad' : 'warning'}>
            <div className="bw-match-notice-body">
              <div className="min-w-0">
                <p className="font-semibold">
                  {lineupCheck.errors.length > 0
                    ? `BLV-NRW-Hinweis: ${lineupCheck.errors.length} Aufstellungsfehler`
                    : 'BLV-NRW-Hinweis zur Aufstellung'}
                </p>
                <ul className="mt-1 space-y-0.5 text-sm">
                  {[...lineupCheck.errors, ...lineupCheck.warnings].map(
                    (issue, index) => (
                      <li key={`${issue.code}-${index}`}>{issue.message}</li>
                    ),
                  )}
                </ul>
              </div>
              {onSortLineup && (
                <Button kind="main" icon="sort" onClick={onSortLineup}>
                  Auto-Sortieren
                </Button>
              )}
            </div>
          </Note>
        </div>
      )}
    </div>
  );
}
