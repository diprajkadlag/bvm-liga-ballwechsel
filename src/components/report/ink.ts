import type { Signature } from '../../domain/signature';

/**
 * The pen of the signature screen. A slow finger leaves more ink than a fast
 * one, as with a real pen. The line takes exactly the same way as in the PDF
 * (`strokeToSegments` in domain/signature.ts): each point pulls the line, and
 * the line goes through the middle between two points.
 *
 * Length unit of a stroke: PIXELS_PER_UNIT (300 px), matching domain/signature.ts.
 */
export interface InkStroke {
  /** [x0, y0, x1, y1, …], the form in which a signature is stored. */
  points: number[];
  /** Width of the line at each point. */
  widths: number[];
}

/** A signature with the width of its line. The PDF needs only the strokes. */
export interface InkSignature extends Signature {
  widths?: number[][];
}

const WIDEST = 0.0145;
const THINNEST = 0.0062;
/** Units per second. A faster finger does not make the line thinner. */
const FULL_SPEED = 3.4;
/** The width follows the finger with this delay in milliseconds, so it never jumps. */
const DELAY = 38;
/** A line changes its width in steps of this size (pixels). Nobody sees them. */
const WIDTH_STEP = 0.3;

/** Width of the line when the pen touches the paper. */
export const FIRST_WIDTH = 0.0115;

const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** Width of the line after a step of `distance` in `ms` milliseconds. */
export function nextWidth(before: number, distance: number, ms: number): number {
  const time = Math.max(1, ms);
  const speed = Math.min(1, (distance / time) * (1000 / FULL_SPEED));
  const wanted = WIDEST - (WIDEST - THINNEST) * speed;
  return round(before + (wanted - before) * (1 - Math.exp(-time / DELAY)));
}

interface Spot {
  x: number;
  y: number;
  width: number;
}

function spotAt({ points, widths }: InkStroke, index: number, scale: number): Spot {
  return {
    x: points[2 * index]! * scale,
    y: points[2 * index + 1]! * scale,
    width: (widths[index] ?? FIRST_WIDTH) * scale,
  };
}

const middle = (a: Spot, b: Spot): Spot => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  width: (a.width + b.width) / 2,
});

interface Curve {
  from: Spot;
  over: Spot;
  to: Spot;
}

/** The curve around point `index`. It is final as soon as the next point is there. */
function curveAt(stroke: InkStroke, index: number, scale: number): Curve {
  const over = spotAt(stroke, index, scale);
  const before = spotAt(stroke, index - 1, scale);
  return {
    from: index === 1 ? before : middle(before, over),
    over,
    to: middle(over, spotAt(stroke, index + 1, scale)),
  };
}

/** The straight end of a stroke, from the last final curve to the finger. */
function endOf(stroke: InkStroke, scale: number): { from: Spot; to: Spot } {
  const count = stroke.widths.length;
  const to = spotAt(stroke, count - 1, scale);
  // A single tap is a dot
  if (count === 1) return { from: to, to: { ...to, x: to.x + 0.01 } };
  const before = spotAt(stroke, count - 2, scale);
  return { from: count === 2 ? before : middle(before, to), to };
}

/** A part of a curve, from `a` to `b` (0 to 1), as one more curve. */
function part({ from, over, to }: Curve, a: number, b: number): number[] {
  const at = (p: 'x' | 'y', s: number, t: number) =>
    (1 - s) * (1 - t) * from[p] + ((1 - s) * t + (1 - t) * s) * over[p] + s * t * to[p];
  return [at('x', a, a), at('y', a, a), at('x', a, b), at('y', a, b), at('x', b, b), at('y', b, b)];
}

type Paper = CanvasRenderingContext2D;

function paintCurve(paper: Paper, curve: Curve): void {
  const change = curve.to.width - curve.from.width;
  const parts = Math.min(16, Math.ceil(Math.abs(change) / WIDTH_STEP) || 1);
  for (let i = 0; i < parts; i++) {
    const [x0, y0, cx, cy, x1, y1] = part(curve, i / parts, (i + 1) / parts) as [
      number, number, number, number, number, number,
    ];
    paper.lineWidth = curve.from.width + (change * (i + 0.5)) / parts;
    paper.beginPath();
    paper.moveTo(x0, y0);
    paper.quadraticCurveTo(cx, cy, x1, y1);
    paper.stroke();
  }
}

/**
 * Paints all final curves of a stroke from point `first` on. Returns the point
 * at which the next call has to start, so nothing is painted twice.
 */
export function paintCurves(
  paper: Paper,
  stroke: InkStroke,
  scale: number,
  first = 1,
): number {
  const last = stroke.widths.length - 1;
  for (let i = first; i < last; i++) paintCurve(paper, curveAt(stroke, i, scale));
  return Math.max(first, last);
}

/** Box around the painted end: left, top, right, bottom in pixels. */
export type Box = [number, number, number, number];

/**
 * Paints the end of a stroke up to the finger. `ahead` are places in pixels
 * where the browser expects the finger next: the screen needs a moment to show
 * a line, and these places fill exactly this moment.
 */
export function paintEnd(
  paper: Paper,
  stroke: InkStroke,
  scale: number,
  ahead: readonly (readonly [number, number])[] = [],
): Box {
  const { from, to } = endOf(stroke, scale);
  paper.lineWidth = to.width;
  paper.beginPath();
  paper.moveTo(from.x, from.y);
  paper.lineTo(to.x, to.y);
  const box: Box = [
    Math.min(from.x, to.x), Math.min(from.y, to.y),
    Math.max(from.x, to.x), Math.max(from.y, to.y),
  ];
  for (const [x, y] of ahead) {
    paper.lineTo(x, y);
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  paper.stroke();
  const edge = to.width + 2;
  return [box[0] - edge, box[1] - edge, box[2] + edge, box[3] + edge];
}

/** Paints a finished stroke. */
export function paintStroke(paper: Paper, stroke: InkStroke, scale: number): void {
  paintCurves(paper, stroke, scale);
  paintEnd(paper, stroke, scale);
}

/** Line widths of the small picture in pixels, from a fast to a slow finger. */
const PICTURE_WIDTHS = [1.3, 1.6, 1.9, 2.3, 2.7];

export interface InkPath {
  width: number;
  d: string;
}

/**
 * The signature as SVG: one path for each width of the line. `scale`, `left`
 * and `top` place units into the coordinates of the picture.
 */
export function inkPaths(
  { strokes, widths }: InkSignature,
  scale: number,
  left: number,
  top: number,
): InkPath[] {
  const lines = PICTURE_WIDTHS.map(() => '');
  const n = (value: number) => String(Math.round(value * 10) / 10);
  const at = ({ x, y }: Spot) => `${n(x + left)} ${n(y + top)}`;
  const levelOf = (width: number) => {
    const share = (width / scale - THINNEST) / (WIDEST - THINNEST);
    return Math.min(4, Math.max(0, Math.round(share * 4)));
  };

  strokes.forEach((points, index) => {
    const count = Math.floor(points.length / 2);
    if (count === 0) return;
    const stroke: InkStroke = {
      points,
      widths: widths?.[index] ?? Array<number>(count).fill((WIDEST + THINNEST) / 2),
    };
    if (stroke.widths.length !== count) stroke.widths = Array<number>(count).fill(FIRST_WIDTH);
    let level = -1;
    for (let i = 1; i < count - 1; i++) {
      const { from, over, to } = curveAt(stroke, i, scale);
      const next = levelOf(over.width);
      lines[next] += `${next === level ? '' : `M${at(from)}`}Q${at(over)} ${at(to)}`;
      level = next;
    }
    const end = endOf(stroke, scale);
    lines[levelOf(end.to.width)] += `M${at(end.from)}L${at(end.to)}`;
  });
  return lines.flatMap((d, i) => (d ? [{ width: PICTURE_WIDTHS[i]!, d }] : []));
}
