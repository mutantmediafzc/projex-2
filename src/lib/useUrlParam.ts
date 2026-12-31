"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * A page's tab (or similar choice) kept in the address bar, e.g. ?tab=reports, so a refresh, the Back
 * button and a shared link all open the same tab. The first value (the default) leaves the address clean.
 */
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("popstate", onChange);
  };
}

export function useUrlParam<T extends string>(key: string, fallback: T, allowed?: readonly T[]): [T, (next: T) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get(key),
    () => null,
  );
  const value = (raw !== null && (!allowed || (allowed as readonly string[]).includes(raw)) ? raw : fallback) as T;
  const set = useCallback(
    (next: T) => {
      const url = new URL(window.location.href);
      if (next === fallback) url.searchParams.delete(key);
      else url.searchParams.set(key, next);
      // Next.js keeps its router state in history.state, so it is passed along unchanged.
      window.history.replaceState(window.history.state, "", url);
      listeners.forEach((listener) => listener());
    },
    [key, fallback],
  );
  return [value, set];
}
