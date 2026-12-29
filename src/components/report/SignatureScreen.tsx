import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton } from '../../design/Button';
import '../../design/report.css';
import { hasEnoughInk } from '../../domain/signature';
import { useDialogA11y } from '../../design/useDialogA11y';
import { InkPad } from './InkPad';
import type { InkSignature, InkStroke } from './ink';

interface SignatureScreenProps {
  /** Who signs, e.g. "Mannschaftsführer Heimmannschaft" */
  role: string;
  teamName: string;
  /** The result or protest that the captain confirms */
  summary: string;
  onCancel: () => void;
  onDone: (signature: InkSignature) => void;
}

/** Below this width (pixels) an upright screen is a phone in one hand. */
const PHONE_WIDTH = 640;

/**
 * The part of the page that is on the screen. It is smaller than the window
 * while the page is enlarged, and the pad must fit into it: a finger on the
 * pad cannot move the page.
 */
const readViewport = () => {
  const view = window.visualViewport;
  return {
    left: view?.offsetLeft ?? 0,
    top: view?.offsetTop ?? 0,
    width: view?.width ?? window.innerWidth,
    height: view?.height ?? window.innerHeight,
    zoom: view?.scale ?? 1,
  };
};

function useViewport() {
  const [viewport, setViewport] = useState(readViewport);
  useEffect(() => {
    const update = () => setViewport(readViewport());
    const view = window.visualViewport;
    window.addEventListener('resize', update);
    view?.addEventListener('resize', update);
    view?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      view?.removeEventListener('resize', update);
      view?.removeEventListener('scroll', update);
    };
  }, []);
  return viewport;
}

/**
 * Android can hide the browser bars and turn the screen, even when the phone
 * is locked to the upright position. iPhones do not allow it. There, the
 * content is turned instead (see `turned` below).
 */
async function openLandscapeFullscreen(element: HTMLElement): Promise<void> {
  try {
    await element.requestFullscreen({ navigationUI: 'hide' });
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: 'landscape') => Promise<void>;
    };
    await orientation.lock?.('landscape');
  } catch {
    // Not supported: the screen works in its normal size as well
  }
}

/** Full-screen pad on which a captain signs with a finger, a pen or a mouse. */
export function SignatureScreen({
  role,
  teamName,
  summary,
  onCancel,
  onDone,
}: SignatureScreenProps) {
  const screenRef = useRef<HTMLDivElement>(null);
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [resetCount, setResetCount] = useState(0);
  const viewport = useViewport();

  const cancel = () => {
    if (strokes.length > 0 && !window.confirm('Unterschrift verwerfen?')) return;
    onCancel();
  };
  useDialogA11y(true, screenRef, cancel);

  // A signature needs width: on an upright phone the content lies on its side
  const turned =
    viewport.height > viewport.width &&
    viewport.width * viewport.zoom < PHONE_WIDTH;

  useEffect(() => {
    const element = screenRef.current;
    const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches;
    if (!element?.requestFullscreen || !isTouchDevice) return;
    void openLandscapeFullscreen(element);
    return () => {
      screen.orientation?.unlock?.();
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  const rawStrokes = strokes.map((stroke) => stroke.points);
  const canFinish = hasEnoughInk(rawStrokes);

  const handleClear = () => {
    setStrokes([]);
    setResetCount((count) => count + 1);
  };

  const handleDone = () => {
    onDone({
      strokes: strokes.map((stroke) => stroke.points),
      widths: strokes.map((stroke) => stroke.widths),
      signedAt: new Date().toISOString(),
    });
  };

  return createPortal(
    <div
      ref={screenRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="signature-title"
      className="bw-sigscreen"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        className="bw-sigscreen-frame"
        style={{
          top: viewport.top,
          left: viewport.left + (turned ? viewport.width : 0),
          width: turned ? viewport.height : viewport.width,
          height: turned ? viewport.width : viewport.height,
          transform: turned ? 'rotate(90deg)' : undefined,
          transformOrigin: 'top left',
        }}
      >
        <div className="bw-sigscreen-bar">
          <IconButton icon="close" label="Abbrechen" onClick={cancel} />
          <div className="bw-sigscreen-meta">
            <h2 id="signature-title" className="bw-sigscreen-title">
              Unterschrift {teamName}
            </h2>
            <p className="bw-sigscreen-summary">{summary}</p>
          </div>
          <div className="bw-sigscreen-actions">
            <Button
              kind="plain"
              disabled={strokes.length === 0}
              onClick={handleClear}
            >
              Löschen
            </Button>
            <Button
              kind="main"
              icon="check"
              disabled={!canFinish}
              onClick={handleDone}
            >
              Fertig
            </Button>
          </div>
        </div>

        <InkPad
          isTurned={turned}
          strokes={strokes}
          resetCount={resetCount}
          onStroke={(stroke) => setStrokes((all) => [...all, stroke])}
        >
          <div className="bw-pad-line" aria-hidden="true" />
          <p className="bw-pad-role" aria-hidden="true">
            {role}
          </p>
          {strokes.length === 0 && (
            <p className="bw-pad-prompt" aria-hidden="true">
              Mit dem Finger auf der Linie unterschreiben
            </p>
          )}
        </InkPad>
      </div>
    </div>,
    document.body,
  );
}
