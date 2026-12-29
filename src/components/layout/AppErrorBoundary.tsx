import { Component, type ReactNode } from 'react';
import { Button } from '../../design/Button';
import { Flight } from '../../design/Flight';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

/**
 * Shows a message with a reload button instead of a white page when a part of
 * the app fails, for example when a page was never opened online before and the
 * device is offline now.
 */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown): void {
    console.error('[app] Seite konnte nicht angezeigt werden:', error);
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return (
      <div className="bw-page flex min-h-[100dvh] items-center">
        <div role="alert" className="bw-state">
          <div className="bw-state-court">
            <Flight flight={{ kind: 'lost' }} />
          </div>
          <h1 className="bw-title">Diese Seite konnte nicht geladen werden</h1>
          <p className="bw-state-text">
            {isOffline
              ? 'Du bist offline und diese Seite ist auf dem Gerät noch nicht gespeichert.'
              : 'Meistens hilft es, die App neu zu laden.'}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button kind="main" onClick={() => window.location.reload()}>
              Neu laden
            </Button>
            <Button
              onClick={() => {
                window.location.hash = '#/teams';
                window.location.reload();
              }}
            >
              Zur Startseite
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
