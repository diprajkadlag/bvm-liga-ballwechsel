import type { CSSProperties } from 'react';

interface LandingProps {
  /** 0 = everything lost, 0.5 = on the net, 1 = everything won. */
  share: number;
  /** A team or player of BVM gets the colours of the flights, all others stay quiet. */
  isOwn?: boolean;
}

/**
 * A share as a landing point: right of the net means more won than lost, and
 * the distance says how much. Put it in a column of a list or table. The net
 * runs through all rows. The exact numbers always stand next to it.
 */
export function Landing({ share, isOwn = false }: LandingProps) {
  const x = Math.min(1, Math.max(0, share)) * 100;
  return (
    <span
      className={`bw-landing ${isOwn ? (x < 50 ? 'is-lost' : 'is-won') : ''}`}
      style={
        {
          '--x': `${x}%`,
          '--from': `${Math.min(50, x)}%`,
          '--way': `${Math.abs(x - 50)}%`,
        } as CSSProperties
      }
      aria-hidden="true"
    />
  );
}

/** Head of the column with the landing points: minus left, plus right of the net. */
export function NetHead({ label }: { label: string }) {
  return (
    <th scope="col" className="bw-net-col">
      <span className="sr-only">{label}</span>
      <span className="bw-net-head" aria-hidden="true">
        <span>−</span>
        <span>+</span>
      </span>
    </th>
  );
}
