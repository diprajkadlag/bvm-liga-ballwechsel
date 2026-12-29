import { useState } from 'react';
import { Button, ButtonAnchor } from '../../design/Button';
import { hallAddress, hallName } from '../../design/format';
import { buildGoogleMapsUrl } from '../../domain/timezone';
import type { Hall } from '../../types/domain';
import { copyText } from '../../utils/shareLink';

interface MatchVenueProps {
  hall: Hall | undefined;
  /** Emphasizes the Route button as the main action (before a match). */
  isPrimary?: boolean;
  onSaveCalendar: () => void;
}

/** Where the match is played: hall, full address, route, copy and calendar file. */
export function MatchVenue({
  hall,
  isPrimary = false,
  onSaveCalendar,
}: MatchVenueProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!hall) return;
    const text = [
      hallName(hall),
      hall.street,
      `${hall.postalCode} ${hall.city}`.trim(),
    ]
      .filter(Boolean)
      .join(', ');
    if (!(await copyText(text, 'Adresse kopieren:'))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  if (!hall) {
    return (
      <div>
        <p className="text-ink-soft">Die Halle ist noch nicht bekannt.</p>
        <div className="bw-venue-actions">
          <Button icon="calendarAdd" onClick={onSaveCalendar}>
            In den Kalender
          </Button>
        </div>
      </div>
    );
  }

  const title = hallName(hall);
  const addressLine = title.includes(hall.street)
    ? `${hall.postalCode} ${hall.city}`.trim()
    : hallAddress(hall);
  const metaParts = [
    hall.clubAffiliation,
    hall.courtCount ? `${hall.courtCount} Felder` : null,
  ].filter(Boolean);

  return (
    <div>
      <p className="bw-venue-name">{title}</p>
      {addressLine && <address className="bw-venue-address">{addressLine}</address>}
      {metaParts.length > 0 && (
        <p className="bw-venue-meta">{metaParts.join(', ')}</p>
      )}
      {hall.notes && <p className="bw-venue-meta">{hall.notes}</p>}

      <div className="bw-venue-actions">
        <ButtonAnchor
          kind={isPrimary ? 'main' : 'plain'}
          icon="route"
          href={buildGoogleMapsUrl(hall)}
        >
          Route
        </ButtonAnchor>
        <Button
          icon={copied ? 'check' : 'copy'}
          onClick={() => void handleCopy()}
        >
          {copied ? 'Adresse kopiert' : 'Adresse kopieren'}
        </Button>
        <Button icon="calendarAdd" onClick={onSaveCalendar}>
          In den Kalender
        </Button>
      </div>
    </div>
  );
}
