import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { TONE_COLOR } from './Flight';
import type { FlightSpec } from './matchView';
import { drawWhenSeen, prefersReducedMotion, type FlightMotion } from './motion';
import {
  buildLane,
  lanePath,
  laneX,
  netHeight,
  STRIP,
  STRIP_WIDE,
  type Lane,
} from './rallyPath';
import { Shuttle } from './Shuttle';

export interface RallyItem {
  id: string;
  flight: FlightSpec;
  /** The match in one sentence, for screen readers. */
  label: string;
  /** Date at the foot of the window: "Sa 19.12." */
  foot: string;
  /** Short name of the month: "Dez". The strip writes it once per month. */
  month: string;
}

interface RallyProps {
  items: readonly RallyItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Name of the slider, for example "Saison von BVM 7". */
  label: string;
  /** With a key, the season draws itself once from the first match to the last. */
  drawKey?: string;
}

const PAD = 10;
const FOOT = 28;
/** Space that the name of a month needs. */
const MONTH = 30;

interface Metrics {
  count: number;
  big: number;
  small: number;
  width: number;
}

function measure(width: number, count: number): Metrics {
  const free = Math.max(1, width - 2 * PAD);
  const wanted = Math.min(230, Math.max(116, width * 0.33));
  const big = Math.min(free, Math.max(wanted, free / Math.max(1, count)));
  return { count, big, small: count > 1 ? (free - big) / (count - 1) : 0, width };
}

/** Width of a lane while the window stands at `position` (0.5 = first match). */
function widthOf(index: number, position: number, m: Metrics): number {
  return m.small + (m.big - m.small) * Math.max(0, 1 - Math.abs(index + 0.5 - position));
}

/**
 * The season as a rally along one net. The window opens the match under the
 * thumb. A person drags along the season, taps a flight or uses the arrow keys.
 */
export function Rally({ items, selectedId, onSelect, label, drawKey }: RallyProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<SVGGElement>(null);
  const shuttleRef = useRef<SVGGElement>(null);
  const laneRefs = useRef<(SVGGElement | null)[]>([]);
  const monthRefs = useRef<(SVGTextElement | null)[]>([]);
  const meshId = useId();
  const [width, setWidth] = useState(0);

  const scale = width >= 700 ? STRIP_WIDE : STRIP;
  const lanes = useMemo(
    () => items.map((item) => buildLane(item.flight, scale)),
    [items, scale],
  );
  const selected = Math.max(
    0,
    items.findIndex((item) => item.id === selectedId),
  );
  const position = useRef(selected + 0.5);
  const drag = useRef<{ x: number; position: number } | null>(null);
  const glide = useRef(0);

  // The strip is only as high as the season needs. Bad seasons stay readable.
  const top = Math.min(-0.7 * scale.half, ...lanes.map((lane) => lane.top - 12));
  const bottom = Math.max(scale.near + 16, ...lanes.map((lane) => lane.bottom + 12));
  const height = Math.round(bottom - top + FOOT);
  const ground = -top;
  const metrics = useMemo(() => measure(width, items.length), [items.length, width]);

  /** Moves the window and stretches the lanes. Only runs on plain SVG values. */
  const layout = useCallback(() => {
    if (metrics.width === 0) return;
    const p = position.current;
    const left = Math.min(metrics.count - 1, Math.max(0, Math.floor(p - 0.5)));
    const start = PAD + left * metrics.small + metrics.small * Math.max(0, p - 0.5 - left);
    windowRef.current?.setAttribute('transform', `translate(${start} 0)`);
    // The text below may follow the window (see .bw-stage)
    frameRef.current?.parentElement?.style.setProperty('--window', `${start}px`);

    let x = PAD;
    let monthEnd = 0;
    lanes.forEach((lane, index) => {
      const group = laneRefs.current[index];
      const w = widthOf(index, p, metrics);
      if (group) placeLane(group, lane, x, w, ground);
      const month = monthRefs.current[index];
      if (month) {
        const at = Math.min(x + 1, metrics.width - PAD - MONTH);
        const isFree =
          at >= monthEnd && (at + MONTH < start || at > start + metrics.big + 2);
        month.style.display = isFree ? '' : 'none';
        month.setAttribute('x', String(at));
        if (isFree) monthEnd = at + MONTH;
      }
      if (index === Math.min(lanes.length - 1, Math.floor(p))) {
        const tip = shuttleRef.current;
        const end = lane.solid.length > 1 && lane.mark?.kind === 'dot' ? lane.mark : null;
        if (tip) {
          tip.style.display = end ? '' : 'none';
          if (end) {
            const before = lane.solid[lane.solid.length - 2]!;
            const angle = Math.atan2(end.y - before.y, laneX(end.u, w) - laneX(before.u, w));
            tip.setAttribute(
              'transform',
              `translate(${x + laneX(end.u, w)} ${ground + end.y}) rotate(${(angle * 180) / Math.PI})`,
            );
          }
        }
      }
      x += w;
    });
  }, [ground, lanes, metrics]);

  const moveTo = useCallback(
    (target: number, isInstant = false) => {
      window.cancelAnimationFrame(glide.current);
      const from = position.current;
      if (isInstant || prefersReducedMotion() || Math.abs(target - from) < 0.01) {
        position.current = target;
        layout();
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 170);
        position.current = from + (target - from) * (1 - (1 - t) ** 3);
        layout();
        if (t < 1) glide.current = window.requestAnimationFrame(step);
      };
      glide.current = window.requestAnimationFrame(step);
    },
    [layout],
  );

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    setWidth(frame.clientWidth);
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(() => setWidth(frame.clientWidth));
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(layout);

  // A new choice from outside (or from the keyboard) moves the window
  useEffect(() => {
    if (!drag.current) moveTo(selected + 0.5);
    return () => window.cancelAnimationFrame(glide.current);
  }, [moveTo, selected]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!drawKey || !frame || width === 0) return undefined;
    return drawWhenSeen(frame, drawKey, () =>
      lanes.flatMap((lane, index): FlightMotion[] => {
        const group = laneRefs.current[index];
        const line = group?.querySelector<SVGPathElement>('.bw-lane-solid');
        if (!group || !line) return [];
        const w = widthOf(index, position.current, metrics);
        return [
          {
            line,
            mark:
              index === Math.floor(position.current)
                ? shuttleRef.current
                : group.querySelector<SVGElement>('.bw-lane-mark'),
            points: lane.solid.map((p, i) => ({
              x: laneX(p.u, w),
              y: p.y,
              angle: 0,
              time: lane.times[i] ?? i,
            })),
            duration: 480,
            delay: 75 * index,
          },
        ];
      }),
    );
  }, [drawKey, lanes, metrics, width]);

  const choose = (index: number) => {
    const item = items[Math.min(items.length - 1, Math.max(0, index))];
    if (item && item.id !== selectedId) onSelect(item.id);
  };

  const xOf = (event: PointerEvent) =>
    event.clientX - (frameRef.current?.getBoundingClientRect().left ?? 0);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || items.length === 0) return;
    const x = xOf(event);
    // Which flight does the finger touch right now?
    let edge = PAD;
    let index = 0;
    for (; index < items.length - 1; index++) {
      edge += widthOf(index, position.current, metrics);
      if (x < edge) break;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x, position: index + 0.5 };
    moveTo(index + 0.5);
    choose(index);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    // From the touched flight, the way to both edges covers the whole season
    const x = xOf(event);
    const last = items.length - 0.5;
    const leftWay = Math.max(1, start.x - PAD - 8);
    const rightWay = Math.max(1, metrics.width - PAD - 8 - start.x);
    if (Math.abs(x - start.x) < 3) return;
    const next =
      x < start.x
        ? start.position - ((start.x - x) / leftWay) * (start.position - 0.5)
        : start.position + ((x - start.x) / rightWay) * (last - start.position);
    const clamped = Math.min(last, Math.max(0.5, next));
    moveTo(clamped, true);
    choose(Math.floor(clamped));
  };

  const onPointerEnd = () => {
    if (!drag.current) return;
    drag.current = null;
    moveTo(Math.min(items.length - 1, Math.floor(position.current)) + 0.5);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      PageDown: -3,
      PageUp: 3,
      Home: -items.length,
      End: items.length,
    };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    choose(selected + step);
  };

  const cord = ground - netHeight(scale);

  return (
    <div
      ref={frameRef}
      className="bw-rally"
      style={{ height }}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={Math.max(1, items.length)}
      aria-valuenow={selected + 1}
      aria-valuetext={items[selected]?.label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true" focusable="false">
          <defs>
            <pattern id={meshId} width="4.5" height="4.5" patternUnits="userSpaceOnUse">
              <path d="M0 0H4.5M0 0V4.5" stroke="var(--ink)" strokeWidth="0.7" opacity="0.4" />
            </pattern>
          </defs>
          <g ref={windowRef}>
            <rect
              width={metrics.big}
              height={height}
              rx="10"
              fill="var(--surface)"
            />
            <text
              x={metrics.big / 2}
              y={height - 9}
              textAnchor="middle"
              className="bw-rally-foot"
            >
              {items[selected]?.foot}
            </text>
          </g>
          <rect
            y={cord}
            width={width}
            height={ground - cord}
            fill={`url(#${meshId})`}
          />
          <path d={`M0 ${cord}H${width}`} stroke="var(--ink)" strokeWidth="2" />
          {lanes.map((lane, index) => (
            <g
              key={items[index]!.id}
              ref={(element) => {
                laneRefs.current[index] = element;
              }}
              className={index === selected ? 'bw-lane is-open' : 'bw-lane'}
              style={{ color: laneColor(lane) }}
            >
              {lane.dotted.length > 0 && <path className="bw-lane-dotted" />}
              {lane.solid.length > 0 && <path className="bw-lane-solid" pathLength={1} />}
              <LaneMark lane={lane} />
            </g>
          ))}
          {items.map(
            (item, index) =>
              item.month !== items[index - 1]?.month && (
                <text
                  key={item.id}
                  ref={(element) => {
                    monthRefs.current[index] = element;
                  }}
                  className="bw-rally-month"
                  y={height - 9}
                >
                  {item.month}
                </text>
              ),
          )}
          <g ref={shuttleRef}>
            {lanes[selected] && (
              <Shuttle
                color={TONE_COLOR[lanes[selected].tone]}
                isLive={lanes[selected].isLive}
              />
            )}
          </g>
        </svg>
      )}
    </div>
  );
}

function LaneMark({ lane }: { lane: Lane }) {
  if (!lane.mark) return null;
  if (lane.mark.kind === 'cross') {
    return <path className="bw-lane-mark bw-lane-cross" d="M-3.5-3.5 3.5 3.5M3.5-3.5-3.5 3.5" />;
  }
  return (
    <circle
      r={lane.mark.kind === 'ring' ? 3 : 3.4}
      className={`bw-lane-mark ${lane.mark.kind === 'ring' ? 'is-ring' : ''} ${lane.isLive ? 'is-live' : ''}`}
    />
  );
}

/** Played flights have the colour of the winner. All others stay quiet. */
function laneColor(lane: Lane): string {
  if (lane.isLive) return 'var(--ink)';
  return lane.solid.length === 0 && lane.tone === 'neutral'
    ? 'var(--ink-soft)'
    : TONE_COLOR[lane.tone];
}

/** What is already drawn in each group, so that a drag writes only changes. */
const placed = new WeakMap<Element, { lane: Lane; width: number }>();

/** Writes the place of one lane into the drawing. */
function placeLane(group: SVGGElement, lane: Lane, x: number, width: number, ground: number) {
  group.setAttribute('transform', `translate(${x} ${ground})`);
  const before = placed.get(group);
  if (before?.lane === lane && before.width === width) return;
  placed.set(group, { lane, width });
  group
    .querySelector('.bw-lane-solid')
    ?.setAttribute('d', lanePath(lane.solid, width));
  group
    .querySelector('.bw-lane-dotted')
    ?.setAttribute('d', lanePath(lane.dotted, width));
  if (lane.mark) {
    group
      .querySelector('.bw-lane-mark')
      ?.setAttribute('transform', `translate(${laneX(lane.mark.u, width)} ${lane.mark.y})`);
  }
}
