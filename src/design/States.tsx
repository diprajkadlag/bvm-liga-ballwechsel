import { useEffect, type ReactNode } from 'react';
import { Button } from './Button';
import { Flight } from './Flight';
import { Icon, type IconName } from './Icon';

/** Data is on its way. It keeps the height of the content that follows. */
export function Loading({ text = 'Spiele werden geladen' }: { text?: string }) {
  return (
    <div role="status" className="bw-state bw-loading">
      <div className="bw-state-court">
        <Flight flight={{ kind: 'coming' }} />
      </div>
      <p>{text}</p>
    </div>
  );
}

interface EmptyProps {
  title: string;
  /** Says what a person can do now. */
  children?: ReactNode;
  action?: ReactNode;
}

/** Nothing to show here. Say why and what to do next. */
export function Empty({ title, children, action }: EmptyProps) {
  return (
    <div className="bw-state">
      <div className="bw-state-court is-empty">
        <Flight flight={{ kind: 'none' }} />
      </div>
      <p className="bw-lead">{title}</p>
      {children && <div className="bw-state-text">{children}</div>}
      {action && <div className="mt-4 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

interface LoadErrorProps {
  title?: string;
  message: string;
  onRetry: () => void;
}

/** Loading failed: the shuttle did not come over the net. */
export function LoadError({
  title = 'Spieldaten konnten nicht geladen werden',
  message,
  onRetry,
}: LoadErrorProps) {
  useEffect(() => {
    console.warn('[data] Spieldaten nicht geladen:', message);
  }, [message]);

  const isOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;

  return (
    <div role="alert" className="bw-state">
      <div className="bw-state-court">
        <Flight flight={{ kind: 'lost' }} />
      </div>
      <h1 className="bw-lead">{title}</h1>
      <p className="bw-state-text">
        {isOffline
          ? 'Du bist offline und die Spieldaten sind auf dem Gerät noch nicht gespeichert.'
          : 'Meistens hilft ein neuer Versuch. Bleibt die Meldung, schreib uns bitte über „Feedback“.'}
      </p>
      <div className="mt-4">
        <Button kind="main" onClick={onRetry}>
          Erneut versuchen
        </Button>
      </div>
    </div>
  );
}

type NoteTone = 'info' | 'good' | 'warning' | 'bad';

const NOTE_ICON: Record<NoteTone, IconName> = {
  info: 'info',
  good: 'check',
  warning: 'warning',
  bad: 'warning',
};

/** A short message inside the page. The icon and the words carry the meaning. */
export function Note({
  tone = 'info',
  children,
  isStatus = false,
}: {
  tone?: NoteTone;
  children: ReactNode;
  /** Screen readers read it out when it appears. */
  isStatus?: boolean;
}) {
  return (
    <div className={`bw-note bw-note-${tone}`} role={isStatus ? 'status' : undefined}>
      <Icon name={NOTE_ICON[tone]} size={20} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
