import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useSavedScrollY } from '../layout/usePageChange';

const DEFAULT_STEP = 12;

/** Matches of one team. Such a short list is drawn in one step. */
export const SHORT_LIST = 20;

interface GrowingOptions {
  /** Optional floor for items rendered on the first screen. */
  initial?: number;
  /** Number of items added in each step (defaults to 12). */
  step?: number;
  /** Minimum count needed right away (e.g. for a `?date=` target). */
  minCount?: number;
}

/**
 * Number of matches that a long list draws now. It starts with the matches of
 * the first screen (after "back": down to the old position) and grows in small
 * steps, so a slow phone shows the page early. Soon all matches are in the page,
 * because the search of the browser and the print need them.
 */
export function useGrowingCount(
  total: number,
  listKey: string,
  heightPerMatch: number,
  { initial = 0, step = DEFAULT_STEP, minCount = 0 }: GrowingOptions = {},
) {
  const savedY = useSavedScrollY();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const matchesDownTo = (y: number) =>
    Math.max(
      initial,
      minCount,
      Math.ceil((y + window.innerHeight) / heightPerMatch),
    );
  const [drawn, setDrawn] = useState(() => ({
    listKey,
    count: matchesDownTo(savedY),
  }));

  // Another filter gives a new list
  const current =
    drawn.listKey === listKey
      ? Math.max(drawn.count, minCount)
      : matchesDownTo(0);
  const isComplete = total <= SHORT_LIST || current >= total;

  const loadMore = useCallback(() => {
    setDrawn((prev) => {
      const base =
        prev.listKey === listKey
          ? Math.max(prev.count, minCount)
          : Math.max(initial, minCount);
      return { listKey, count: Math.min(total, base + step) };
    });
  }, [initial, listKey, minCount, step, total]);

  useEffect(() => {
    if (isComplete) return undefined;
    const timer = window.setTimeout(() =>
      setDrawn({ listKey, count: Math.min(total, current + step) }),
    );
    return () => window.clearTimeout(timer);
  }, [isComplete, listKey, current, step, total]);

  // A print does not wait for the next steps. A layout effect listens from the
  // first moment, so no print can come too early.
  useLayoutEffect(() => {
    if (isComplete) return undefined;
    const drawAll = () => flushSync(() => setDrawn({ listKey, count: total }));
    window.addEventListener('beforeprint', drawAll);
    return () => window.removeEventListener('beforeprint', drawAll);
  }, [isComplete, listKey, total]);

  return {
    count: isComplete ? total : current,
    hasMore: !isComplete,
    loadMore,
    sentinelRef,
  };
}
