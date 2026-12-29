import { useId, useState } from 'react';
import { Button } from '../../design/Button';
import '../../design/captain.css';
import { Dialog } from '../../design/Dialog';
import { Icon } from '../../design/Icon';
import { Note } from '../../design/States';
import {
  buildGuestLineupUrl,
  buildWhatsAppShareUrl,
} from '../../domain/guestLineup';
import { formatGermanDate, formatGermanTimestamp } from '../../domain/timezone';
import type { GuestLineup, Tie } from '../../types/domain';
import { copyText } from '../../utils/shareLink';
import { CaptainIcon } from './CaptainIcon';

interface OpponentLineupShareModalProps {
  tie: Tie;
  seasonId: string;
  token: string;
  /** True when the database does not know this link yet (offline or pending PIN). */
  isWaiting?: boolean;
  guestLineup: GuestLineup | null;
  onClearGuestLineup?: () => Promise<void>;
  onRevokeToken: () => Promise<void>;
  onClose: () => void;
}

export function OpponentLineupShareModal({
  tie,
  seasonId,
  token,
  isWaiting = false,
  guestLineup,
  onClearGuestLineup,
  onRevokeToken,
  onClose,
}: OpponentLineupShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const urlInputId = useId();

  const guestUrl = buildGuestLineupUrl(tie.id, seasonId, token);
  const whatsAppMsg = [
    `Hallo! Hier könnt ihr vorab eure Aufstellung für ${tie.homeTeamName} vs. ${tie.awayTeamName} (${formatGermanDate(tie.scheduledAt)}) eintragen.`,
    'Hinweis: Dieser Link erlaubt nur die Eingabe eurer Spielernamen — keine Spielstände.',
    guestUrl,
  ].join('\n\n');

  const handleCopy = async () => {
    if (!(await copyText(guestUrl, 'Gegner-Link kopieren:'))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  const handleClear = async () => {
    if (!onClearGuestLineup) return;
    setClearing(true);
    try {
      await onClearGuestLineup();
    } finally {
      setClearing(false);
    }
  };

  const handleRevoke = async () => {
    setRevoking(true);
    try {
      await onRevokeToken();
      onClose();
    } finally {
      setRevoking(false);
    }
  };

  const submittedCount = guestLineup
    ? Object.values(guestLineup.lineup).filter(
        (arr) => Array.isArray(arr) && arr.some((s) => s.trim().length > 0),
      ).length
    : 0;

  return (
    <Dialog
      isOpen
      title="Gegner-Link für Aufstellung"
      onClose={onClose}
    >
      <div className="bw-share-stack">
        <p className="bw-small bw-cap-name">
          {tie.opponentName}, {formatGermanDate(tie.scheduledAt)}
        </p>

        <p className="bw-cap-wrap">
          <strong>Nur Aufstellung:</strong> Der Gegner kann ausschließlich
          seine eigenen Spielernamen eintragen — <strong>keine Ergebnisse</strong>{' '}
          und keine BVM-Spieler ändern.
        </p>

        {isWaiting ? (
          <Note tone="warning" isStatus>
            <p className="bw-cap-wrap">
              <strong>Link ist noch nicht aktiv.</strong> Er funktioniert,
              sobald dieses Handy senden kann (Internet und richtige Team-PIN
              nötig).
            </p>
          </Note>
        ) : submittedCount > 0 && guestLineup ? (
          <Note tone="good" isStatus>
            <p className="bw-cap-wrap">
              <strong>Aufstellung eingegangen</strong> ({submittedCount}{' '}
              Disziplinen
              {guestLineup.submittedBy ? `, ${guestLineup.submittedBy}` : ''},{' '}
              {formatGermanTimestamp(guestLineup.updatedAt)})
            </p>
          </Note>
        ) : (
          <Note tone="info">
            <p className="bw-cap-wrap">
              <strong>Link ist aktiv, Aufstellung noch offen.</strong> Der
              Gegner hat noch nicht gesendet.
            </p>
          </Note>
        )}

        <div className="bw-field">
          <label htmlFor={urlInputId} className="bw-label">
            Link für den Gegner
          </label>
          <input
            id={urlInputId}
            type="text"
            readOnly
            value={guestUrl}
            onFocus={(event) => event.currentTarget.select()}
            className="bw-input bw-share-url"
          />
        </div>

        <div className="bw-share-actions">
          <a
            href={buildWhatsAppShareUrl(whatsAppMsg)}
            target="_blank"
            rel="noopener noreferrer"
            className="bw-btn bw-btn-main w-full"
          >
            <CaptainIcon name="chat" size={20} />
            <span>Per WhatsApp senden</span>
          </a>

          <Button
            icon={copied ? 'check' : 'copy'}
            onClick={() => void handleCopy()}
            className="w-full"
          >
            {copied ? 'Gegner-Link kopiert' : 'Gegner-Link kopieren'}
          </Button>

          {submittedCount > 0 && onClearGuestLineup && (
            <button
              type="button"
              disabled={clearing}
              onClick={() => void handleClear()}
              className="bw-btn bw-btn-plain w-full"
            >
              <CaptainIcon name="trash" size={20} />
              <span>
                {clearing ? 'Leert …' : 'Gegner-Aufstellung leeren'}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={revoking}
            onClick={() => void handleRevoke()}
            className="bw-btn bw-btn-quiet is-danger w-full"
          >
            <Icon name="captain" size={18} />
            <span>
              {revoking
                ? 'Sperrt …'
                : 'Gegner-Link sperren (Änderungen stoppen)'}
            </span>
          </button>
        </div>
      </div>
    </Dialog>
  );
}
