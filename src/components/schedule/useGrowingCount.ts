import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useSavedScrollY } from '../layout/usePageChange';

/** Matches of one team. Such a short list is drawn in one step. */
export const SHORT_LIST = 20;

interface GrowingOptions {
  /** Number of items rendered on the first screen before scrolling. */
  initial?: number;
  /** Number of items added each time the reader nears the end. */
  step?: number;
  /** Minimum count needed right away (e.g. for a `?date=` target). */
  minCount?: number;
}

/**
 * Progressive list window that keeps the first view lean (well under 1,500
 * elements) while growing seamlessly as the reader scrolls down, restoring
 * the exact scroll position after Back, and expanding everything for printing.
 */
export function useGrowingCount(
  total: number,
  listKey: string,
  heightPerMatch: number,
  { initial = 18, step = 18, minCount = 0 }: GrowingOptions = {},
) {
  const savedY = useSavedScrollY();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const startCount = Math.max(
    initial,
    minCount,
    savedY > 0
      ? Math.ceil((savedY + window.innerHeight * 1.2) / heightPerMatch)
      : 0,
  );
  const [drawn, setDrawn] = useState(() => ({
    listKey,
    count: startCount,
  }));

  const current =
    drawn.listKey === listKey
      ? Math.max(drawn.count, minCount)
      : Math.max(initial, minCount);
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
    const drawAll = () => flushSync(() => setDrawn({ listKey, count: total }));
    window.addEventListener('beforeprint', drawAll);

    const node = sentinelRef.current;
    const observer =
      node && typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((entry) => entry.isIntersecting)) {
                loadMore();
              }
            },
            { rootMargin: '600px 0px' },
          )
        : null;
    if (node && observer) observer.observe(node);

    return () => {
      window.removeEventListener('beforeprint', drawAll);
      observer?.disconnect();
    };
  }, [isComplete, listKey, total, loadMore]);

  return {
    count: isComplete ? total : current,
    hasMore: !isComplete,
    loadMore,
    sentinelRef,
  };
}
