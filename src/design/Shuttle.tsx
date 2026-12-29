interface ShuttleProps {
  color: string;
  scale?: number;
  /** Live shuttles are yellow, like a nylon shuttle. */
  isLive?: boolean;
}

/**
 * The shuttle at the tip of a flight. It points to the right: the cork flies
 * first. Use it inside an SVG and turn it with the flight.
 */
export function Shuttle({ color, scale = 1, isLive = false }: ShuttleProps) {
  const outline = isLive ? 'var(--ink)' : color;
  return (
    <g transform={scale === 1 ? undefined : `scale(${scale})`}>
      <path
        d="M-2-3.1-13-6.6V6.6L-2 3.1Z"
        fill={isLive ? 'var(--live)' : 'var(--air)'}
        stroke={outline}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M-3-3.6H-.4A3.6 3.6 0 0 1-.4 3.6H-3Z" fill={outline} />
    </g>
  );
}
