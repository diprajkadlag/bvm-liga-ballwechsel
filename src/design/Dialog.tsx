import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { IconButton } from './Button';

interface DialogProps {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Buttons that stay in view at the lower edge. */
  footer?: ReactNode;
  /** Wide dialogs for lists and score entry. */
  isWide?: boolean;
}

/**
 * The only dialog frame. On a phone it is a sheet at the lower edge, in reach
 * of the thumb. On a large screen it stands in the middle. It keeps the focus,
 * closes with Escape, with the cross and with a tap beside it.
 */
export function Dialog({ isOpen, title, onClose, children, footer, isWide = false }: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogA11y(isOpen, ref, onClose);

  useEffect(() => {
    if (!isOpen) return undefined;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className="bw-scrim" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`bw-dialog ${isWide ? 'is-wide' : ''}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="bw-dialog-head">
          <h2 id={titleId} className="bw-title">
            {title}
          </h2>
          <IconButton icon="close" label="Schließen" onClick={onClose} />
        </div>
        <div className="bw-dialog-body">{children}</div>
        {footer && <div className="bw-dialog-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
