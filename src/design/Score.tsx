type NumberSize = 's' | 'm' | 'l' | 'xl';

interface PairProps {
  left: number;
  right: number;
  sign: string;
  size: NumberSize;
  className?: string;
}

function NumberPair({ left, right, sign, size, className = '' }: PairProps) {
  return (
    <span className={`bw-score bw-score-${size} ${className}`}>
      <span className={left > right ? 'is-more' : undefined}>{left}</span>
      <span className="bw-score-sign">{sign}</span>
      <span className={right > left ? 'is-more' : undefined}>{right}</span>
    </span>
  );
}

interface ScoreProps {
  home: number;
  guest: number;
  size?: NumberSize;
  className?: string;
}

/**
 * A score. The higher number is heavy, the lower number is light. Only scores
 * and points have a colon in this design, never a time.
 */
export function Score({ home, guest, size = 'l', className }: ScoreProps) {
  return <NumberPair left={home} right={guest} sign=":" size={size} className={className} />;
}

/** Matches won and lost by one player or team: "5–4". Never with a colon. */
export function WinLoss({
  wins,
  losses,
  className,
}: {
  wins: number;
  losses: number;
  className?: string;
}) {
  return (
    <>
      <span className="sr-only">
        {wins} gewonnen, {losses} verloren
      </span>
      <span aria-hidden="true">
        <NumberPair left={wins} right={losses} sign="–" size="s" className={className} />
      </span>
    </>
  );
}
