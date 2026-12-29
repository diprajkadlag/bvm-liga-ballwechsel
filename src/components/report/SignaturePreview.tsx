import { signatureBounds } from '../../domain/signature';
import { inkPaths, type InkSignature } from './ink';

const VIEW_WIDTH = 240;
const VIEW_HEIGHT = 64;
const PAD_X = 10;
const PAD_Y = 8;

export function SignaturePreview({
  signature,
  label,
}: {
  signature: InkSignature;
  label: string;
}) {
  const bounds = signatureBounds(signature.strokes);
  if (!bounds) return null;

  const scale = Math.min(
    (VIEW_WIDTH - 2 * PAD_X) / Math.max(bounds.width, 0.01),
    (VIEW_HEIGHT - 2 * PAD_Y) / Math.max(bounds.height, 0.01),
    160,
  );
  const left = (VIEW_WIDTH - bounds.width * scale) / 2 - bounds.x * scale;
  const top = (VIEW_HEIGHT - bounds.height * scale) / 2 - bounds.y * scale;
  const paths = inkPaths(signature, scale, left, top);

  return (
    <svg
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      role="img"
      aria-label={label}
      className="bw-sign-preview"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths.map(({ width, d }, index) => (
        <path key={index} d={d} strokeWidth={width} />
      ))}
    </svg>
  );
}
