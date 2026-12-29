import { useEffect, useState } from 'react';

const QUERY = '(min-width: 48rem)';

function read(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}

/** True when the screen has room for all columns of a table (768 px and more). */
export function useIsWide(): boolean {
  const [isWide, setIsWide] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia(QUERY);
    const update = () => setIsWide(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);
  return isWide;
}
