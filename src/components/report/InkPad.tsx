import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { PIXELS_PER_UNIT, signatureBounds } from '../../domain/signature';
import {
  FIRST_WIDTH,
  nextWidth,
  paintCurves,
  paintEnd,
  paintStroke,
  type Box,
  type InkStroke,
} from './ink';

/** Points that are closer than this add nothing to the line. */
const MIN_STEP = 0.003;
/** A finger that moves less than this only holds the phone. */
const RESTING_SIZE = 0.05;
/** The line may run ahead of the finger for this time (milliseconds), not more. */
const AHEAD = 20;

interface ActiveStroke extends InkStroke {
  pointerId: number;
  /** Another finger came while this one was on the glass. */
  isOvertaken: boolean;
  time: number;
  /** Curves before this point are already on the dry layer. */
  painted: number;
  /** The pad does not move while a finger is on it, so one look is enough. */
  box: DOMRect;
}

function isResting({ points, isOvertaken }: ActiveStroke): boolean {
  if (!isOvertaken) return false;
  const bounds = signatureBounds([points]);
  return (
    bounds !== null && Math.max(bounds.width, bounds.height) < RESTING_SIZE
  );
}

interface InkPadProps {
  /** The content lies on its side: the finger moves along the other axis. */
  isTurned: boolean;
  strokes: readonly InkStroke[];
  /** Incrementing this clears active touches and pen-only priority (e.g. "Löschen"). */
  resetCount: number;
  onStroke: (stroke: InkStroke) => void;
  /** Everything that is printed on the paper, below the ink. */
  children?: ReactNode;
}

/**
 * The paper. It has two layers: ink that is dry (each curve is painted once)
 * and the active stroke end under the finger (painted again with each movement
 * plus browser-predicted points). Multiple touches are tracked independently so
 * a resting hand or thumb never interrupts a signature, a pen takes priority,
 * and cancelled touches are erased cleanly.
 */
export function InkPad({
  isTurned,
  strokes,
  resetCount,
  onStroke,
  children,
}: InkPadProps) {
  const padRef = useRef<HTMLDivElement>(null);
  const dryRef = useRef<HTMLCanvasElement>(null);
  const wetRef = useRef<HTMLCanvasElement>(null);
  const wetBox = useRef<Box | null>(null);
  const activeStrokes = useRef(new Map<number, ActiveStroke>());
  const usesPen = useRef(false);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const pad = padRef.current;
    if (!pad || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      setSize({ width, height });
    });
    observer.observe(pad);
    return () => observer.disconnect();
  }, []);

  // Pixels per unit. After a turn of the phone it shrinks until all ink fits.
  const ink = useMemo(
    () => signatureBounds(strokes.map((stroke) => stroke.points)),
    [strokes],
  );
  const scale =
    Math.min(
      PIXELS_PER_UNIT,
      size.width > 0 && ink && ink.x + ink.width > 0
        ? size.width / (ink.x + ink.width)
        : Infinity,
      size.height > 0 && ink && ink.y + ink.height > 0
        ? size.height / (ink.y + ink.height)
        : Infinity,
    ) || PIXELS_PER_UNIT;

  const paperOf = (canvas: HTMLCanvasElement | null) =>
    canvas?.getContext('2d') ?? null;

  const wipeWet = useCallback(
    (full = false) => {
      const paper = paperOf(wetRef.current);
      const box = wetBox.current;
      wetBox.current = null;
      if (!paper) return;
      if (full || !box) {
        paper.clearRect(0, 0, size.width, size.height);
      } else {
        paper.clearRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
      }
    },
    [size.height, size.width],
  );

  const paintAll = useCallback(() => {
    const paper = paperOf(dryRef.current);
    if (!paper) return;
    paper.clearRect(0, 0, size.width, size.height);
    strokes.forEach((stroke) => paintStroke(paper, stroke, scale));
  }, [scale, size.height, size.width, strokes]);

  // The canvas has as many pixels as the screen. A new size empties it.
  useLayoutEffect(() => {
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    for (const canvas of [dryRef.current, wetRef.current]) {
      if (!canvas) continue;
      canvas.width = Math.round(size.width * ratio);
      canvas.height = Math.round(size.height * ratio);
      const paper = paperOf(canvas);
      if (!paper) continue;
      paper.setTransform(ratio, 0, 0, ratio, 0, 0);
      paper.lineCap = 'round';
      paper.lineJoin = 'round';
      paper.strokeStyle = getComputedStyle(canvas).color;
    }
    wetBox.current = null;
  }, [size]);

  useLayoutEffect(() => {
    paintAll();
  }, [paintAll]);

  useEffect(() => {
    usesPen.current = false;
    activeStrokes.current.clear();
    wipeWet(true);
  }, [resetCount, wipeWet]);

  const addPoint = (stroke: ActiveStroke, event: PointerEvent) => {
    const { points, widths, box } = stroke;
    const [left, top] = isTurned
      ? [event.clientY - box.top, box.right - event.clientX]
      : [event.clientX - box.left, event.clientY - box.top];
    // A finger can leave the pad in the middle of a stroke
    const toUnits = (pixels: number, limit: number) =>
      Math.round((Math.min(Math.max(pixels, 0), limit) / scale) * 1e4) / 1e4;
    const x = toUnits(left, size.width);
    const y = toUnits(top, size.height);
    if (points.length === 0) {
      points.push(x, y);
      widths.push(FIRST_WIDTH);
      stroke.time = event.timeStamp;
      return;
    }
    const step = Math.hypot(x - points.at(-2)!, y - points.at(-1)!);
    if (step < MIN_STEP) return;
    points.push(x, y);
    widths.push(nextWidth(widths.at(-1)!, step, event.timeStamp - stroke.time));
    stroke.time = event.timeStamp;
  };

  const predictedOf = (stroke: ActiveStroke, event?: PointerEvent) => {
    if (!event) return [];
    const { box } = stroke;
    return (event.getPredictedEvents?.() ?? [])
      .filter((guess) => guess.timeStamp - event.timeStamp <= AHEAD)
      .map((guess): [number, number] =>
        isTurned
          ? [guess.clientY - box.top, box.right - guess.clientX]
          : [guess.clientX - box.left, guess.clientY - box.top],
      );
  };

  // React does not render while a finger moves: the line must not lag behind
  const paintActive = (triggerEvent?: PointerEvent) => {
    const active = activeStrokes.current;
    const dry = paperOf(dryRef.current);
    const wet = paperOf(wetRef.current);
    if (!dry || !wet) return;

    if (active.size === 0) {
      wipeWet(true);
      return;
    }

    if (active.size === 1) {
      const [stroke] = active.values();
      if (!stroke || isResting(stroke)) {
        wipeWet(true);
        return;
      }
      stroke.painted = paintCurves(dry, stroke, scale, stroke.painted);
      wipeWet();
      const ahead =
        triggerEvent && stroke.pointerId === triggerEvent.pointerId
          ? predictedOf(stroke, triggerEvent)
          : [];
      wetBox.current = paintEnd(wet, stroke, scale, ahead);
      return;
    }

    // Multiple active touches: draw non-resting strokes on the wet layer so a
    // resting thumb or palm never leaves stray ink on the dry layer.
    wipeWet(true);
    for (const stroke of active.values()) {
      if (isResting(stroke)) continue;
      paintCurves(wet, stroke, scale, 1);
      const ahead =
        triggerEvent && stroke.pointerId === triggerEvent.pointerId
          ? predictedOf(stroke, triggerEvent)
          : [];
      paintEnd(wet, stroke, scale, ahead);
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const active = activeStrokes.current;
    const isPen = event.pointerType === 'pen';
    // Next to a pen, everything else on the glass is the hand
    if (isPen && !usesPen.current) {
      active.clear();
      wipeWet(true);
      paintAll();
    }
    usesPen.current ||= isPen;
    if (usesPen.current && !isPen) return;

    if (active.size > 0) {
      for (const existing of active.values()) {
        existing.isOvertaken = true;
        existing.painted = 1;
      }
      // Wipe any dry ink from a finger that may turn out to be a resting hand
      paintAll();
    }

    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetic pointer events in tests may not have an active pointer capture
    }

    const stroke: ActiveStroke = {
      points: [],
      widths: [],
      pointerId: event.pointerId,
      isOvertaken: false,
      time: event.timeStamp,
      painted: 1,
      box: event.currentTarget.getBoundingClientRect(),
    };
    active.set(event.pointerId, stroke);
    addPoint(stroke, event.nativeEvent);
    paintActive(event.nativeEvent);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const stroke = activeStrokes.current.get(event.pointerId);
    if (!stroke) return;
    // Phones measure more often than they redraw: take all points in between
    const between = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const point of between.length > 0 ? between : [event.nativeEvent]) {
      addPoint(stroke, point);
    }
    paintActive(event.nativeEvent);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const stroke = activeStrokes.current.get(event.pointerId);
    if (!stroke) return;
    activeStrokes.current.delete(event.pointerId);
    wipeWet(true);
    if (!isResting(stroke)) {
      onStroke({ points: stroke.points, widths: stroke.widths });
    } else {
      paintAll();
    }
    if (activeStrokes.current.size > 0) {
      paintActive();
    }
  };

  // The phone takes a touch back when it was the ball of the hand
  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!activeStrokes.current.delete(event.pointerId)) return;
    wipeWet(true);
    paintAll();
    if (activeStrokes.current.size > 0) {
      paintActive();
    }
  };

  return (
    <div
      ref={padRef}
      data-testid="signature-pad"
      className="bw-pad"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      {children}
      <canvas ref={dryRef} aria-hidden="true" />
      <canvas ref={wetRef} aria-hidden="true" />
    </div>
  );
}
