import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

export interface AsyncState<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/** Minimal data-loading hook with race protection. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const run = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fnRef = useCallback(fn, deps);
  useEffect(() => {
    const id = ++run.current;
    setLoading(true);
    fnRef()
      .then((d) => { if (id === run.current) { setData(d); setError(null); } })
      .catch((e: unknown) => { if (id === run.current) setError(e instanceof ApiError ? e.message : 'Đã có lỗi xảy ra.'); })
      .finally(() => { if (id === run.current) setLoading(false); });
  }, [fnRef, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
