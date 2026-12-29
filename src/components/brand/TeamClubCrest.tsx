import { useState } from 'react';
import { clubConfig } from '../../config/clubConfig';
import { getClubCrestSpec, isBvmClub } from '../../config/clubCrests';
import { assetUrl } from '../../utils/assetUrl';
import { ClubLogo } from './ClubLogo';

type CrestSize = 'xs' | 'sm' | 'md' | 'lg';

interface TeamClubCrestProps {
  teamName: string;
  size?: CrestSize;
  /** Without the round plate: the parent gives the plate (see TeamMark). */
  isBare?: boolean;
  className?: string;
}

const PLATE: Record<CrestSize, string> = {
  xs: 'h-5 w-5 p-[1.5px]',
  sm: 'h-7 w-7 p-[2px]',
  md: 'h-10 w-10 p-1',
  lg: 'h-12 w-12 p-1 sm:h-14 sm:w-14',
};

const SHIELD = 'M5 3H27V15C27 22.2 21.6 26.8 16 29 10.4 26.8 5 22.2 5 15Z';

/**
 * The crest of a club. Clubs without a picture get a shield in their colours
 * with two letters, so every team has a mark.
 */
export function TeamClubCrest({
  teamName,
  size = 'md',
  isBare = false,
  className = '',
}: TeamClubCrestProps) {
  const [hasFailed, setHasFailed] = useState(false);
  const frame = `inline-grid shrink-0 place-items-center overflow-hidden ${className}`;
  const plate = isBare ? frame : `${frame} rounded-full bg-white ${PLATE[size]}`;

  if (isBvmClub(teamName)) {
    return (
      <span className={plate}>
        <ClubLogo className="h-full w-full" hasPlate={false} />
      </span>
    );
  }

  const spec = getClubCrestSpec(teamName);

  if (clubConfig.useOpponentOfficialLogos && spec.localLogoPath && !hasFailed) {
    return (
      <span
        title={spec.clubName}
        className={spec.logoBackdrop === 'dark' ? `${plate} rounded-full bg-slate-900` : plate}
      >
        <img
          src={assetUrl(spec.localLogoPath)}
          alt={`Vereinswappen ${spec.clubName}`}
          loading="lazy"
          decoding="async"
          onError={() => setHasFailed(true)}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  const clipId = `crest-${spec.slug}-${size}`;

  return (
    <span className={plate} title={spec.clubName} aria-hidden="true">
      <svg viewBox="4 2 24 28" className="h-full w-full" focusable="false">
        <defs>
          <clipPath id={clipId}>
            <path d={SHIELD} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <rect width="32" height="32" fill={spec.primary} />
          {spec.pattern === 'split' && (
            <rect x="16" width="16" height="32" fill={spec.secondary} opacity="0.28" />
          )}
          {spec.pattern === 'sash' && (
            <path d="M0 24 26 0 32 6 6 30Z" fill={spec.secondary} opacity="0.32" />
          )}
          {spec.pattern === 'stripes' && (
            <path
              d="M9 0h3.5v32H9zM19.5 0H23v32h-3.5z"
              fill={spec.secondary}
              opacity="0.28"
            />
          )}
          {spec.pattern === 'chevron' && (
            <path
              d="M4 22 16 14 28 22V26L16 18 4 26Z"
              fill={spec.secondary}
              opacity="0.45"
            />
          )}
          {spec.pattern === 'ring' && (
            <circle
              cx="16"
              cy="15"
              r="9.5"
              fill="none"
              stroke={spec.secondary}
              strokeWidth="1.8"
              opacity="0.55"
            />
          )}
        </g>
        <text
          x="16"
          y="16"
          textAnchor="middle"
          dominantBaseline="central"
          fill={spec.textOnPrimary}
          fontSize="11"
          fontWeight="700"
        >
          {spec.monogram}
        </text>
      </svg>
    </span>
  );
}
