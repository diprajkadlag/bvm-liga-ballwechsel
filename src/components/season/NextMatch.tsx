import { useId } from 'react';
import { useLeagueData } from '../../context/LeagueDataContext';
import { Button, ButtonAnchor, ButtonLink } from '../../design/Button';
import { clock, dayShort, daysUntil, hallAddress, hallName, until } from '../../design/format';
import { OpponentName } from '../../design/MatchRow';
import type { MatchView } from '../../design/matchView';
import { TeamMark } from '../../design/TeamMark';
import { buildGoogleMapsUrl } from '../../domain/timezone';
import type { Team, Venue } from '../../types/domain';
import { buildSingleTieIcs, downloadIcsFile } from '../../utils/icsExport';

interface NextMatchProps {
  view: MatchView;
  team: Team | undefined;
  venue: Venue | undefined;
  now: Date;
}

/** When and where is the next match? The date is the headline. */
export function NextMatch({ view, team, venue, now }: NextMatchProps) {
  const { seasonId, withSeasonParam } = useLeagueData();
  const titleId = useId();
  const { tie } = view;
  const isToday = daysUntil(tie.scheduledAt, now) === 0;
  const hasBegun = view.state === 'begun';

  const saveDate = () =>
    downloadIcsFile(
      `${view.ownName.replace(/\s+/g, '-')}-${tie.scheduledAt.slice(0, 10)}.ics`,
      buildSingleTieIcs({ tie, team, venue, seasonId }),
    );

  return (
    <section aria-labelledby={titleId} className="bw-next">
      <h2 id={titleId} className="bw-next-title">
        {hasBegun
          ? 'Hat begonnen, noch kein Stand'
          : view.state === 'postponed'
            ? 'Verlegt, bisher geplant für'
            : `Nächstes Spiel ${until(tie.scheduledAt, now)}`}
      </h2>
      <p className="bw-display">
        <span className="block">{isToday ? 'Heute' : dayShort(tie.scheduledAt)}</span>
        <span className="block">{clock(tie.scheduledAt)}</span>
      </p>
      <TeamMark clubName={view.opponentName} className="bw-next-mark" />
      <div className="bw-next-place">
        <p>
          <OpponentName view={view} className="bw-title" />
        </p>
        {venue ? (
          <address className="mt-1 not-italic text-ink-soft">
            {hallName(venue)}
            <br />
            {hallName(venue).includes(venue.street)
              ? `${venue.postalCode} ${venue.city}`
              : hallAddress(venue)}
          </address>
        ) : (
          <p className="mt-1 text-ink-soft">Die Halle ist noch nicht bekannt.</p>
        )}
      </div>
      <div className="bw-next-actions">
        {venue && (
          <ButtonAnchor kind="main" icon="route" href={buildGoogleMapsUrl(venue)}>
            Route
          </ButtonAnchor>
        )}
        <Button icon="calendarAdd" onClick={saveDate} aria-label="Termin in den Kalender speichern">
          <span className="max-sm:hidden">In den Kalender</span>
          <span className="sm:hidden">Kalender</span>
        </Button>
        <ButtonLink kind="quiet" to={withSeasonParam(`/match/${tie.id}`)}>
          Zum Spiel
        </ButtonLink>
      </div>
    </section>
  );
}
