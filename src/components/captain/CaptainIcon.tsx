/** Icons that only the captain needs. Same 1.8 px stroke as src/design/Icon.tsx. */
const PATHS = {
  undo: 'M8.5 5.5 4.5 9.5l4 4M5 9.5h9a5 5 0 0 1 0 10h-3',
  chat: 'M5 19.5l1-3.6A7.6 7.6 0 1 1 9 18.6zM9.5 11h5M9.5 14h3',
  trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.5 10.5v5.5M13.5 10.5v5.5',
  upload: 'M12 15V4M8 7.5 12 3.8l4 3.7M5 20h14',
  minus: 'M6 12h12',
  plus: 'M12 6v12M6 12h12',
  reset: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9M4.5 4.5V9H9',
} as const;

export type CaptainIconName = keyof typeof PATHS;

export function CaptainIcon({
  name,
  size = 20,
}: {
  name: CaptainIconName;
  size?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className="shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
