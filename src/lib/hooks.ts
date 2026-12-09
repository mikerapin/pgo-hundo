import { useEffect, useState } from 'preact/hooks';
import type { BossesFile } from '../data/schema';
import { loadBosses } from './data';

const REFETCH_MS = 15 * 60_000;

// Calls fn each time the page comes back into view; returns the cleanup.
function onVisible(fn: () => void): () => void {
  const handler = () => {
    if (document.visibilityState === 'visible') fn();
  };
  document.addEventListener('visibilitychange', handler);
  return () => document.removeEventListener('visibilitychange', handler);
}

type Bosses = { data: BossesFile | null; error: boolean };

export function useBosses(url: string): Bosses {
  const [state, setState] = useState<Bosses>({ data: null, error: false });
  useEffect(() => {
    let mounted = true;
    const load = () =>
      loadBosses(url).then(
        (data) => {
          if (mounted) setState({ data, error: false });
        },
        (e: unknown) => {
          // A failed refetch keeps the data already shown; only a first load without data is an error.
          console.warn('Raid data load failed', e);
          if (mounted) setState((s) => (s.data ? s : { data: null, error: true }));
        },
      );
    load();
    const timer = setInterval(load, REFETCH_MS);
    const off = onVisible(load);
    return () => {
      mounted = false;
      clearInterval(timer);
      off();
    };
  }, [url]);
  return state;
}

export function useNow(offsetMs: number): Date {
  const [now, setNow] = useState(() => new Date(Date.now() + offsetMs));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Ticks on the minute, so a window that ends at 2:00 PM moves at 2:00 PM, not up to 59 s later.
    const tick = () => {
      const ms = Date.now() + offsetMs;
      setNow(new Date(ms));
      clearTimeout(timer);
      timer = setTimeout(tick, 60_000 - (ms % 60_000));
    };
    tick();
    const off = onVisible(tick);
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [offsetMs]);
  return now;
}
