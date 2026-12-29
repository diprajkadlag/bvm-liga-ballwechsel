import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCaptainAuth } from '../../context/CaptainAuthContext';
import { useLeagueData } from '../../context/LeagueDataContext';
import { useTheme } from '../../context/ThemeContext';
import { Button, IconButton } from '../../design/Button';
import { Icon, type IconName } from '../../design/Icon';
import { isRunning } from '../../design/matchView';
import { PREVIEW_NOTE } from '../../design/preview';
import { ClubLogo } from '../brand/ClubLogo';
import { InstallAppBanner } from '../pwa/InstallAppBanner';
import { Footer } from './Footer';
import { SeasonSwitcher } from './SeasonSwitcher';
import { SyncState } from './SyncState';
import { useIsPageSlow, usePageChange } from './usePageChange';

type NavId = 'teams' | 'live' | 'spielplan' | 'feedback';

const NAV: readonly { id: NavId; to: string; label: string; icon: IconName }[] = [
  { id: 'teams', to: '/teams', label: 'Teams', icon: 'teams' },
  { id: 'live', to: '/live', label: 'Live', icon: 'live' },
  { id: 'spielplan', to: '/spielplan', label: 'Spielplan', icon: 'schedule' },
  { id: 'feedback', to: '/feedback', label: 'Feedback', icon: 'more' },
];

/** Name of each page for the window title and for the screen reader. */
const PAGE_NAMES: Record<string, string> = {
  live: 'Live',
  spielplan: 'Spielplan',
  match: 'Spielbericht',
  feedback: 'Feedback',
  impressum: 'Impressum',
  datenschutz: 'Datenschutz',
};

function activeNav(pathname: string): NavId | null {
  if (pathname === '/' || pathname.startsWith('/teams')) return 'teams';
  if (pathname.startsWith('/live')) return 'live';
  if (pathname.startsWith('/spielplan') || pathname.startsWith('/match')) return 'spielplan';
  return pathname.startsWith('/feedback') ? 'feedback' : null;
}

/** Colour of the browser bar. The theme context sets its own value first. */
function useBrowserColor(theme: 'light' | 'dark') {
  useEffect(() => {
    queueMicrotask(() =>
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', theme === 'dark' ? '#0F1A33' : '#E6EDF4'),
    );
  }, [theme]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const {
    ties,
    isArchivedSeason,
    seasons,
    selectSeason,
    withSeasonParam,
    syncStatus,
    pendingCount,
  } = useLeagueData();
  const { isUnlocked, openPinModal, lock } = useCaptainAuth();
  const { pathname } = useLocation();
  const active = activeNav(pathname);
  const liveCount = useMemo(() => ties.filter((t) => isRunning(t)).length, [ties]);
  const currentId = seasons.find((s) => s.status === 'active')?.id;

  const [, section = '', tieId = ''] = pathname.split('/');
  const openedTie =
    section === 'match' ? ties.find((t) => t.id === tieId) : undefined;
  const pageName = openedTie
    ? `${openedTie.homeTeamName} – ${openedTie.awayTeamName}`
    : (PAGE_NAMES[section] ?? 'Mannschaften');
  const mainRef = useRef<HTMLElement>(null);
  usePageChange(mainRef, pageName);
  const isPageSlow = useIsPageSlow();

  useBrowserColor(theme);

  const links = NAV.map((item) => (
    <Link
      key={item.id}
      to={withSeasonParam(item.to)}
      className="bw-nav-item"
      aria-current={active === item.id ? 'page' : undefined}
    >
      <Icon name={item.icon} size={24} />
      <span>{item.label}</span>
      {item.id === 'live' && liveCount > 0 && (
        <span className="bw-nav-live">
          {liveCount}
          <span className="sr-only"> laufende Begegnungen</span>
        </span>
      )}
    </Link>
  ));

  const captainLabel = isUnlocked ? 'Kapitän: an' : 'Kapitän';

  return (
    <>
      {/* A link with # would change the route, so this is a button */}
      <button
        type="button"
        className="bw-skip bw-btn bw-btn-main"
        onClick={() => mainRef.current?.focus()}
      >
        Zum Inhalt springen
      </button>
      <header className="bw-header doc-print-hide">
        <div className="bw-page bw-header-line">
          <Link to={withSeasonParam('/teams')} className="bw-brand">
            <ClubLogo className="bw-brand-logo" alt="" />
            <span>BVM Liga</span>
          </Link>
          <nav aria-label="Hauptnavigation" className="bw-nav-top">
            {links}
          </nav>
          <div className="bw-header-tools">
            <SeasonSwitcher />
            <IconButton
              icon={theme === 'dark' ? 'sun' : 'moon'}
              label={
                theme === 'dark' ? 'Helles Design aktivieren' : 'Dunkles Design aktivieren'
              }
              onClick={toggleTheme}
            />
            {!isArchivedSeason && (
              <button
                type="button"
                className="bw-captain-top"
                onClick={() => (isUnlocked ? lock() : openPinModal())}
              >
                <Icon name={isUnlocked ? 'captainOpen' : 'captain'} size={20} />
                <span>{captainLabel}</span>
              </button>
            )}
          </div>
        </div>
        {isPageSlow && (
          <div role="status" className="bw-page-slow">
            Seite wird geladen …
          </div>
        )}
      </header>

      <div className="bw-page doc-print-hide">
        <div className="bw-preview">
          {PREVIEW_NOTE && <span>{PREVIEW_NOTE}</span>}
          <SyncState onlyNews />
        </div>
        {isArchivedSeason && (
          <div role="status" className="bw-strip">
            <span>Archiv, nur zum Lesen</span>
            {currentId && (
              <Button kind="quiet" onClick={() => selectSeason(currentId)}>
                Zur aktuellen Saison
              </Button>
            )}
          </div>
        )}
        {isUnlocked && (
          <div className="bw-strip bw-strip-mode">
            <span role="status">
              {syncStatus === 'offline_queued' && pendingCount > 0
                ? pendingCount === 1
                  ? 'Kein Internet: 1 Eintrag wartet hier und wird später gesendet.'
                  : `Kein Internet: ${pendingCount} Einträge warten hier und werden später gesendet.`
                : 'Kapitän-Modus aktiv. Öffne ein Spiel und trage Aufstellung und Ergebnisse ein.'}
            </span>
            {/* On a phone, "Sperren" stands in the navigation below */}
            <Button kind="quiet" onClick={lock} className="max-[60rem]:hidden">
              Sperren
            </Button>
          </div>
        )}
        <InstallAppBanner />
      </div>

      <main
        id="inhalt"
        ref={mainRef}
        tabIndex={-1}
        aria-label={pageName}
        className="bw-page bw-main"
      >
        {children}
      </main>

      <Footer />

      <nav aria-label="Mobile Navigation" className="bw-nav-bottom doc-print-hide">
        {links}
        {isArchivedSeason ? (
          <span className="bw-nav-item is-off">
            <Icon name="captain" size={24} />
            <span>Archiv</span>
          </span>
        ) : (
          <button
            type="button"
            className="bw-nav-item"
            onClick={() => (isUnlocked ? lock() : openPinModal())}
          >
            <Icon name={isUnlocked ? 'captainOpen' : 'captain'} size={24} />
            <span>{isUnlocked ? 'Sperren' : 'Kapitän'}</span>
          </button>
        )}
      </nav>
    </>
  );
}
