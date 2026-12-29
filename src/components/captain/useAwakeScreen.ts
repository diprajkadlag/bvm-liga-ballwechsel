import { useEffect } from 'react';
import { prefersReducedMotion } from '../../design/motion';

/** Keeps the screen on while a captain counts. A dark phone costs a rally. */
export function useAwakeScreen(isActive: boolean): void {
  useEffect(() => {
    if (!isActive || !('wakeLock' in navigator)) return undefined;
    let lock: WakeLockSentinel | null = null;
    let isOver = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (isOver) await next.release();
        else lock = next;
      } catch {
        // The phone saves energy: then its own setting counts
      }
    };
    void request();
    // The phone lets the lock go when the person opens another app
    document.addEventListener('visibilitychange', request);
    return () => {
      isOver = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, [isActive]);
}

/** A short shake, so that the thumb feels the point. Android only. */
export function buzz(pattern: number | number[]): void {
  if (prefersReducedMotion() || typeof navigator.vibrate !== 'function') return;
  navigator.vibrate(pattern);
}
