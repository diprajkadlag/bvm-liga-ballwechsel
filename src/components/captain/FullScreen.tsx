import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from '../../design/Button';
import { useDialogA11y } from '../../design/useDialogA11y';
import '../../design/captain.css';

interface FullScreenProps {
  title: string;
  subtitle?: string;
  /** Stands next to the title, for example the court choice or view switch. */
  aside?: ReactNode;
  /** Called on close button, Escape, and phone back key. May confirm before closing. */
  onClose: () => void;
  closeLabel?: string;
  /** Draws the 2 px net rule directly under the header when no tab bar follows. */
  hasHeaderRule?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * Full-screen frame for one-handed work in the hall: fills the phone so no
 * stray tap closes it, stands centered on desktop, and wires the phone back
 * key and Escape through `useDialogA11y`.
 */
export function FullScreen({
  title,
  subtitle,
  aside,
  onClose,
  closeLabel = 'Schließen',
  hasHeaderRule = false,
  children,
  className = '',
}: FullScreenProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogA11y(true, ref, onClose);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  return createPortal(
    <div className="bw-scrim bw-full-scrim">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`bw-full ${className}`}
      >
        <div className={`bw-full-head ${hasHeaderRule ? 'has-rule' : ''}`}>
          <div className="bw-full-title-wrap">
            <h2 id={titleId} className="bw-full-title">
              {title}
            </h2>
            {subtitle && <p className="bw-full-sub">{subtitle}</p>}
          </div>
          {aside && <div className="bw-full-aside">{aside}</div>}
          <IconButton icon="close" label={closeLabel} onClick={onClose} />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
