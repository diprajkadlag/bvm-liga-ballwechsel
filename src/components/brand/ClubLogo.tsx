import { useState } from 'react';
import { clubConfig, getClubLogoUrl } from '../../config/clubConfig';
import { BvmCrest } from './BvmCrest';

interface ClubLogoProps {
  className?: string;
  alt?: string;
  /** The logo is black. The round light plate keeps it readable in dark mode. */
  hasPlate?: boolean;
}

/** Logo of 1. BV Mülheim. An own shield stands in when the picture fails. */
export function ClubLogo({
  className = 'h-10 w-10',
  alt = clubConfig.clubName,
  hasPlate = true,
}: ClubLogoProps) {
  const [hasFailed, setHasFailed] = useState(false);

  if (!clubConfig.useOfficialLogo || hasFailed) {
    return <BvmCrest className={className} />;
  }

  return (
    <span
      className={`inline-grid shrink-0 place-items-center overflow-hidden ${
        hasPlate ? 'rounded-full bg-(--disc)' : ''
      } ${className}`}
    >
      <img
        src={getClubLogoUrl()}
        alt={alt}
        width={512}
        height={512}
        decoding="async"
        onError={() => setHasFailed(true)}
        className={`object-contain ${hasPlate ? 'h-[80%] w-[80%]' : 'h-full w-full'}`}
      />
    </span>
  );
}
