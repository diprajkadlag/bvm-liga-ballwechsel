import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { clubConfig as brandConfig } from '../../config/clubConfig';
import { useLeagueData } from '../../context/LeagueDataContext';
import { usePwaInstall } from '../../context/PwaInstallContext';
import { clock, dayShort } from '../../design/format';
import { getLatestSyncTimestamp } from '../../domain/timezone';
import { SyncState } from './SyncState';

export function Footer() {
  const { clubConfig, currentSeason, isArchivedSeason, standings, ties, withSeasonParam } =
    useLeagueData();
  const { canPromptInstall, isIosSafari, isInstalled, promptInstall, openIosHelp } =
    usePwaInstall();
  const stamp = useMemo(() => {
    const latest = getLatestSyncTimestamp([
      standings,
      ties.filter((t) => t.syncSource === 'github-sync'),
    ]);
    return latest ? `${dayShort(latest)}, ${clock(latest)}` : null;
  }, [standings, ties]);

  return (
    <footer className="bw-footer doc-print-hide">
      <div className="bw-page grid gap-6 md:grid-cols-[1fr_auto]">
        <div>
          <p className="font-semibold text-ink">
            {clubConfig?.clubName ?? brandConfig.clubName}, {currentSeason.label}
          </p>
          <p className="mt-1">
            {stamp ? `Stand von dbv.turnier.de: ${stamp}` : 'Daten von dbv.turnier.de'}
          </p>
          <p>
            {isArchivedSeason
              ? 'Die Saison ist abgeschlossen.'
              : 'Abgleich: täglich gegen 7:00 und 22:30 Uhr, sonntags auch gegen 20:30 Uhr'}
          </p>
          {!isArchivedSeason && (
            <p className="mt-1">
              <SyncState />
            </p>
          )}
        </div>
        <nav aria-label="Rechtliche Hinweise" className="bw-footer-links">
          {!isInstalled && (canPromptInstall || isIosSafari) && (
            <button
              type="button"
              onClick={() => (canPromptInstall ? void promptInstall() : openIosHelp())}
            >
              App installieren
            </button>
          )}
          <Link to={withSeasonParam('/feedback')}>Feedback</Link>
          <Link to={withSeasonParam('/feedback?section=dokumentation')}>Anleitung</Link>
          <Link to={withSeasonParam('/impressum')}>Impressum</Link>
          <Link to={withSeasonParam('/datenschutz')}>Datenschutz</Link>
        </nav>
      </div>
    </footer>
  );
}
