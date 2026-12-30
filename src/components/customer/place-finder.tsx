"use client";

import { ChevronRight, Map as MapIcon, MapPin } from "lucide-react";
import { useCallback, useState } from "react";
import { PickOnMap } from "@/components/map/pick-on-map";
import { Sheet } from "@/components/ui/sheet";
import { usePlaceSearch } from "@/hooks/use-place-search";
import { CITY } from "@/lib/city";
import { place, PLACES } from "@/lib/data/places";
import { useStore } from "@/lib/store";
import type { Place } from "@/lib/types";

/**
 * Matches for what's typed, anywhere in the state, and a way to choose any spot on the map. Places we only know roughly open
 * the map there first, so nobody is sent to the wrong spot.
 */
export function PlaceResults({ query, near, exclude, mapTitle, meta, onPick }: { query: string; near: { lat: number; lng: number }; exclude?: string; mapTitle: string; meta?: (p: Place) => string; onPick: (id: string) => void }) {
  const addPlace = useStore((s) => s.addPlace);
  /** The map is open, perhaps to check where `about` is. */
  const [map, setMap] = useState<{ about?: Place } | null>(null);
  const { places, searching, offline } = usePlaceSearch(query, near);
  const shown = places.filter((p) => p.id !== exclude);
  const closeMap = useCallback(() => setMap(null), []);
  const choose = (p: Place) => {
    if (p.rough) return setMap({ about: p });
    // Our own landmarks are always known; anything else is remembered with the account.
    if (!PLACES.some((x) => x.id === p.id)) addPlace(p);
    onPick(p.id);
  };

  return (
    <div className="grid gap-3">
      <button type="button" onClick={() => setMap({})} className="flex items-center gap-3 rounded-2xl border-[1.5px] border-line px-3 py-2.5 text-left font-semibold hover:border-ink">
        <MapIcon size={18} className="text-brand" aria-hidden /> Choose on the map
      </button>
      {offline && query.trim() && <p className="rounded-xl bg-danfo-soft px-3 py-2 text-[0.84rem]">We couldn&apos;t search all of {CITY.state} just now, so these are only the main {CITY.name} landmarks. Check your connection and try again.</p>}
      <ul aria-label="Places" aria-busy={searching}>
        {shown.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => choose(p)} className="flex w-full items-center gap-3 border-b border-line px-0.5 py-2.5 text-left">
              <span className="grid size-8 flex-none place-items-center rounded-full bg-surface-2 text-muted">
                <MapPin size={16} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-[0.92rem] font-semibold">{p.name}</b>
                <small className="block text-[0.74rem] text-muted">{[p.area, meta?.(p), p.rough && "check the spot on the map"].filter(Boolean).join(" · ")}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!shown.length && (
        <p className="text-[0.9rem] text-muted" aria-live="polite">
          {searching ? "Searching…" : `No places match “${query.trim()}”. Try the town, village, a landmark or a street, or choose the spot on the map.`}
        </p>
      )}
      {map && (
        <PickOnMap
          title={mapTitle}
          start={map.about ?? near}
          about={map.about}
          onClose={closeMap}
          onPick={(p) => {
            setMap(null);
            choose(p);
          }}
        />
      )}
    </div>
  );
}

/** A form field that holds a place. Tapping it opens the finder. */
export function PlaceField({ id, label, value, exclude, onChange }: { id: string; label: string; value: string | null; exclude?: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = value ? place(value) : null;
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);
  return (
    <div className="grid gap-1.5">
      <span id={`${id}-label`} className="text-[0.85rem] font-bold">
        {label}
      </span>
      <button id={id} type="button" aria-labelledby={`${id}-label ${id}`} onClick={() => setOpen(true)} className="flex min-h-11 items-center gap-2 rounded-xl border-[1.5px] border-line bg-surface px-3 py-1.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{current?.name ?? "Choose a place"}</span>
          {current && <small className="block truncate text-[0.74rem] text-muted">{current.area}</small>}
        </span>
        <ChevronRight size={18} className="flex-none text-muted" aria-hidden />
      </button>
      <Sheet open={open} onClose={close} title={label}>
        <input
          autoFocus
          autoComplete="off"
          aria-label={`Search places in ${CITY.state}`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search places in ${CITY.state}`}
          className="min-h-11 rounded-xl border-[1.5px] border-line bg-surface px-3 font-semibold outline-none focus:border-brand"
        />
        <PlaceResults
          query={query}
          near={current ?? CITY.center}
          exclude={exclude}
          mapTitle={label}
          onPick={(placeId) => {
            onChange(placeId);
            close();
          }}
        />
      </Sheet>
    </div>
  );
}
