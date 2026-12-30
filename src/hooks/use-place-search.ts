"use client";

import { useEffect, useState } from "react";
import { fromFound, localPlaces, PLACES } from "@/lib/data/places";
import type { FoundPlace, Place } from "@/lib/types";

interface Found {
  query: string;
  places: Place[];
  /** The server couldn't be reached, so only the city's best-known landmarks were searched. */
  offline: boolean;
}

/** Places anywhere in the state that match what's typed, best first. Before anything is typed, the city's best-known landmarks. */
export function usePlaceSearch(typed: string, near: { lat: number; lng: number }) {
  const query = typed.trim();
  const at = `${near.lat.toFixed(3)},${near.lng.toFixed(3)}`;
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    if (!query) return;
    const stop = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/places?q=${encodeURIComponent(query)}&near=${at}`, { signal: stop.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((r: { places: FoundPlace[] }) => setFound({ query, places: r.places.map(fromFound), offline: false }))
        .catch(() => {
          if (!stop.signal.aborted) setFound({ query, places: localPlaces(query), offline: true });
        });
    }, 200);
    return () => {
      stop.abort();
      clearTimeout(t);
    };
  }, [query, at]);

  if (!query) return { places: PLACES, searching: false, offline: false };
  // The last results stay up while the next ones are on their way, so the list doesn't flicker.
  return { places: found?.places ?? [], searching: found?.query !== query, offline: !!found?.offline };
}
