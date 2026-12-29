/**
 * Small own icon set. Every icon has the same line as a flight: 1.8 px, round
 * ends, no filled areas except the cork. Add a new icon here, not from a package.
 */
const PATHS = {
  // Navigation
  teams: 'M4.5 18.5v-1.2a4 4 0 0 1 4-4h.5a4 4 0 0 1 4 4v1.2M8.8 10.2a3 3 0 1 0 0-6 3 3 0 0 0 0 6M15.5 13.5a4 4 0 0 1 4 4v1M15.2 4.4a3 3 0 0 1 0 5.6',
  live: 'M3 19h18M12 19v-5M4 13C7 7.5 12.5 4.5 17 8.5',
  schedule: 'M4 7.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10.5h16M8.5 3.5v3.5M15.5 3.5v3.5',
  captain: 'M6 11h12v8H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  captainOpen: 'M6 11h12v8H6zM8.5 11V8a3.5 3.5 0 0 1 6.7-1.4',
  more: 'M5 7h14M5 12h14M5 17h9',
  // Light and dark
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M5.6 18.4l1.3-1.3M17.1 6.9l1.3-1.3',
  moon: 'M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7',
  // Actions
  calendarAdd: 'M20 11V7.5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h6M4 10.5h16M8.5 3.5v3.5M15.5 3.5v3.5M18 15v6M15 18h6',
  route: 'M12 21s6.5-5.8 6.5-11a6.5 6.5 0 1 0-13 0c0 5.2 6.5 11 6.5 11M12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4',
  share: 'M12 15V4M8 7.5 12 3.8l4 3.7M6 11.5v7a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-7',
  copy: 'M9 9h9.5v10.5H9zM15 9V5H5.5v10.5H9',
  download: 'M12 4v11M8 11.5l4 3.7 4-3.7M5 20h14',
  external: 'M10 6H6v12h12v-4M13.5 5H19v5.5M19 5l-8 8',
  sort: 'M8 5v14M4.8 8.2 8 5l3.2 3.2M16 19V5M12.8 15.8 16 19l3.2-3.2',
  swap: 'M5 8.5h13M14.8 5.2l3.2 3.3-3.2 3.3M19 15.5H6M9.2 12.2 6 15.5l3.2 3.3',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  down: 'm6 9.5 6 6 6-6',
  left: 'm14.5 6-6 6 6 6',
  right: 'm9.5 6 6 6-6 6',
  search: 'M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13M16 16l4 4',
  eye: 'M3 12s3.2-6 9-6 9 6 9 6-3.2 6-9 6-9-6-9-6M12 14.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2',
  eyeOff: 'M4 4l16 16M9.5 6.4A9 9 0 0 1 12 6c5.8 0 9 6 9 6a15 15 0 0 1-3 3.6M6.4 8.2A15 15 0 0 0 3 12s3.2 6 9 6a9 9 0 0 0 3.3-.6M10.2 10.2a2.6 2.6 0 0 0 3.6 3.6',
  star: 'm12 4 2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z',
  phone: 'M8 3.5h8a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V5A1.5 1.5 0 0 1 8 3.5M11 17.5h2',
  // States
  warning: 'M12 4 3.5 19h17zM12 10v4M12 16.6v.1',
  info: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17M12 11v5M12 7.8v.1',
  device: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 14.5zM9 20h6M12 16v4',
  connected: 'M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 16.4a3 3 0 0 1 4 0M12 19.4v.1',
  offline: 'M4 4l16 16M4 9.5a12 12 0 0 1 3.6-2.2M11 6.6a12 12 0 0 1 9 2.9M7 13a7.5 7.5 0 0 1 3.6-1.8M10 16.4a3 3 0 0 1 4 0M12 19.4v.1',
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName;
  size?: number;
  /** Fills the shape, for example the star of my team. */
  isFilled?: boolean;
  className?: string;
}

/** Always decorative. The button or link around it carries the text. */
export function Icon({ name, size = 22, isFilled = false, className = '' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
      fill={isFilled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
      {name === 'live' && (
        <circle cx="18.6" cy="10.6" r="2.3" fill="currentColor" stroke="none" />
      )}
    </svg>
  );
}
