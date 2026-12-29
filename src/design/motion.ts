import { fix, thinOut } from './flightPath';

/**
 * The only movement of the design: a flight draws itself once, with the
 * shuttle at its tip. The time comes from the drag formula, so the shuttle is
 * fast at the start and slow before it falls. With "reduced motion" in the
 * settings of the phone, everything stands still.
 */

/** A point of a flight on the screen. `time` is in seconds, `angle` in degrees. */
export interface ScreenPoint {
  x: number;
  y: number;
  angle: number;
  time: number;
}

export interface FlightMotion {
  /** Path with `pathLength={1}`. */
  line: SVGPathElement;
  points: readonly ScreenPoint[];
  duration: number;
  delay?: number;
  /** Flies at the tip of the line. */
  shuttle?: SVGGElement | null;
  /** Appears when the line is complete. */
  mark?: SVGElement | null;
}

/** Flights that a person already saw in this visit. */
const drawn = new Set<string>();

export function prefersReducedMotion(): boolean {
  return (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function canAnimate(element: Element): boolean {
  return typeof element.animate === 'function' && !prefersReducedMotion();
}

/** Position of a shuttle as SVG attribute. */
export function shuttleTransform({ x, y, angle }: Omit<ScreenPoint, 'time'>): string {
  return `translate(${fix(x)} ${fix(y)}) rotate(${fix(angle)})`;
}

function shuttleStyle({ x, y, angle }: ScreenPoint): string {
  return `translate(${fix(x)}px, ${fix(y)}px) rotate(${fix(angle)}deg)`;
}

function prepare({
  line,
  points,
  duration,
  delay = 0,
  shuttle,
  mark,
}: FlightMotion): Animation[] {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const whole = lengths[lengths.length - 1] || 1;
  const end = points[points.length - 1]?.time || 1;
  const steps = thinOut(
    points.map((point, i) => ({
      point,
      share: lengths[i]! / whole,
      offset: Math.min(1, point.time / end),
    })),
    16,
  );
  const timing: KeyframeAnimationOptions = {
    duration,
    delay,
    easing: 'linear',
    fill: 'backwards',
  };
  const animations = [
    line.animate(
      steps.map(({ share, offset }) => ({
        offset,
        strokeDasharray: '1 2',
        strokeDashoffset: String(1.02 - share * 1.02),
      })),
      timing,
    ),
  ];
  if (shuttle) {
    animations.push(
      shuttle.animate(
        steps.map(({ point, offset }) => ({ offset, transform: shuttleStyle(point) })),
        timing,
      ),
    );
  }
  if (mark) {
    animations.push(
      mark.animate(
        [{ opacity: 0 }, { opacity: 0, offset: 0.96 }, { opacity: 1 }],
        timing,
      ),
    );
  }
  return animations;
}

/**
 * Draws flights once when `target` comes into view. `key` remembers them for
 * this visit, so a person who comes back does not see the drawing again.
 * Returns the clean-up for an effect.
 */
export function drawWhenSeen(
  target: Element,
  key: string,
  flights: () => FlightMotion[],
): (() => void) | undefined {
  if (
    drawn.has(key) ||
    !canAnimate(target) ||
    typeof IntersectionObserver !== 'function'
  ) {
    return undefined;
  }
  const animations = flights().flatMap(prepare);
  animations.forEach((animation) => animation.pause());

  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      drawn.add(key);
      animations.forEach((animation) => animation.play());
    },
    { threshold: 0.4 },
  );
  observer.observe(target);
  return () => {
    observer.disconnect();
    animations.forEach((animation) => animation.cancel());
  };
}

/** One quick flight over the net for a new point in a live match. */
export function flyOnce(shuttle: SVGGElement, points: readonly ScreenPoint[]): void {
  if (!canAnimate(shuttle) || points.length < 2) return;
  const end = points[points.length - 1]!.time || 1;
  const steps = thinOut(points, 14);
  shuttle.animate(
    steps.map((point, i) => ({
      offset: Math.min(1, point.time / end),
      transform: shuttleStyle(point),
      opacity: i === steps.length - 1 ? 0 : 1,
    })),
    { duration: 480, easing: 'linear' },
  );
}
