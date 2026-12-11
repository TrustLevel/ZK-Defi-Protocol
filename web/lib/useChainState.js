"use client";

// One view of the chain state for the whole page: loaded once, polled, and
// refreshed after a step. The Pool, Borrow and Lend tabs share it, so switching
// tabs shows it at once instead of loading it again.
import { useCallback, useEffect, useState } from "react";
import { getState } from "./api";

export function useChainState(intervalMs = 15_000) {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const refresh = useCallback(async () => {
    try {
      setState(await getState());
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, intervalMs);
    return () => clearInterval(t);
  }, [refresh, intervalMs]);
  return { state, error, refresh };
}
