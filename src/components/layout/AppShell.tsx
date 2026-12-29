import { useEffect, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { useCaptainAuth } from '../../context/CaptainAuthContext';
import { useLeagueData } from '../../context/LeagueDataContext';
import { useTheme } from '../../context/ThemeContext';
import { Button, IconButton } from '../../design/Button';
import { Icon, type IconName } from '../../design/Icon';
import { PREVIEW_NOTE } from '../../design/preview';
import { ClubLogo } from '../brand/ClubLogo';
import { InstallAppBanner } from '../pwa/InstallAppBanner';
import { Footer } from './Footer';
import { SeasonSwitcher } from './SeasonSwitcher';
import { SyncState } from './SyncState';

type NavId = 'teams' | 'live' | 'spielplan' | 'feedback';

const NAV: readonly { id: NavId; to: string; label: string; icon: IconName }[] = [
  { id: 'teams', to: '/teams', label: 'Teams', icon: 'teams' },
  { id: 'live', to: '/live', label: 'Live', icon: 'live' },
  { id: 'spielplan', to: '/spielplan', label: 'Spielplan', icon: 'schedule' },
  { id: 'feedback', to: '/feedback', label: 'Feedback', icon: 'more' },
];

function activeNav(pathname: string): NavId | null {
  if (pathname === '/' || pathname.startsWith('/teams')) return 'teams';
  if (pathname.startsWith('/live')) return 'live';
  if (pathname.startsWith('/spielplan') || pathname.startsWith('/match')) return 'spielplan';
  return pathname.startsWith('/feedback') ? 'feedback' : null;
}

/** A new page starts at the top. "Back" keeps the place of the reader. */
function useScrollToTop(pathname: string) {
  const type = useNavigationType();
  useLayoutEffect(() => {
    if (type !== 'POP') window.scrollTo(0, 0);
  }, [pathname, type]);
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
  const { ties, isArchivedSeason, seasons, selectSeason, withSeasonParam } =
    useLeagueData();
  const { isUnlocked, openPinModal, lock } = useCaptainAuth();
  const { pathname } = useLocation();
  const active = activeNav(pathname);
  const liveCount = useMemo(() => ties.filter((t) => t.status === 'live').length, [ties]);
  const currentId = seasons.find((s) => s.status === 'active')?.id;

  useScrollToTop(pathname);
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
        onClick={() => document.getElementById('inhalt')?.focus()}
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
          <div className="ml-auto flex items-center">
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
            <span>
              Kapitän-Modus aktiv. Öffne ein Spiel und trage Aufstellung und Ergebnisse ein.
            </span>
            {/* On a phone, "Sperren" stands in the navigation below */}
            <Button kind="quiet" onClick={lock} className="max-[60rem]:hidden">
              Sperren
            </Button>
          </div>
        )}
        <InstallAppBanner />
      </div>

      <main id="inhalt" tabIndex={-1} className="bw-page bw-main">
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
