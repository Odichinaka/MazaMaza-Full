"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap } from "maplibre-gl";
import { MapPin, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { CITY, inServiceArea, STATE_BOX, STATE_LINES } from "@/lib/city";
import { placeFromPin } from "@/lib/location";
import type { Place } from "@/lib/types";
import { MAP_START, MAP_STYLE, MAP_WORKER } from "./style";

/**
 * A full-screen map of the state with a pin fixed in the middle: move the map until the pin is on the spot. For anywhere
 * that has no name to search for, and for places we only know roughly (`about`).
 */
export function PickOnMap({ title, start, about, onPick, onClose }: { title: string; start?: { lat: number; lng: number }; about?: Place; onPick: (p: Place) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const [from] = useState(start);
  const [spot, setSpot] = useState(() => ({ lat: start?.lat ?? MAP_START[1], lng: start?.lng ?? MAP_START[0] }));
  const [named, setNamed] = useState<Place | null>(null);
  const [failed, setFailed] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const covered = inServiceArea(spot);
  const known = named && named.lat === spot.lat && named.lng === spot.lng ? named : null;

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | null = null;
    import("maplibre-gl")
      .then((ml) => {
        if (cancelled || !box.current) return;
        ml.setWorkerUrl(MAP_WORKER);
        const dark = matchMedia("(prefers-color-scheme: dark)").matches;
        const [w, s, e, n] = STATE_BOX;
        const m = (map = new ml.Map({
          container: box.current,
          style: dark ? MAP_STYLE.dark : MAP_STYLE.light,
          center: from ? [from.lng, from.lat] : MAP_START,
          zoom: from ? 15 : 11,
          maxBounds: [w - 0.4, s - 0.4, e + 0.4, n + 0.4],
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
        }));
        m.touchZoomRotate.disableRotation();
        m.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
        m.on("load", () => {
          // The edge of the area we cover.
          m.addSource("state", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: STATE_LINES } } });
          m.addLayer({ id: "state", type: "line", source: "state", paint: { "line-color": dark ? "#d5f02a" : "#0f100d", "line-width": 2, "line-dasharray": [3, 2], "line-opacity": 0.6 } });
        });
        m.on("moveend", () => {
          const c = m.getCenter();
          setSpot({ lat: Math.round(c.lat * 1e5) / 1e5, lng: Math.round(c.lng * 1e5) / 1e5 });
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [from]);

  // Say what's under the pin once the map has been still for a moment.
  useEffect(() => {
    if (!covered) return;
    let current = true;
    const t = setTimeout(() => {
      placeFromPin(spot, about).then((p) => {
        if (current) setNamed(p);
      });
    }, 500);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [spot, covered, about]);

  useEffect(() => {
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  // Drawn straight on the page: inside a sheet, "full screen" would only mean the sheet.
  return createPortal(
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="fixed inset-0 z-[60] flex flex-col bg-bg outline-none">
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2.5">
        <h2 className="font-display text-[1.05rem] font-bold tracking-tight">{title}</h2>
        <button type="button" aria-label="Close the map" onClick={onClose} className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2">
          <X size={20} />
        </button>
      </div>
      {about && !failed && (
        <p className="bg-danfo-soft px-4 py-2 text-[0.84rem]">
          We only know roughly where <b>{about.name}</b> is. Check the pin, and move the map if it isn&apos;t on the exact spot.
        </p>
      )}
      <div className="relative min-h-0 flex-1 bg-[var(--map-land)]">
        <div ref={box} className="size-full" />
        {failed ? (
          <p className="absolute inset-x-6 top-1/3 text-center font-semibold">The map can&apos;t open on this device. Go back and search for {about ? `a street or landmark near ${about.name}` : "the place"} instead.</p>
        ) : (
          <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[92%]" aria-hidden>
            <MapPin size={44} className="fill-danfo text-ink drop-shadow-md" strokeWidth={1.8} />
          </div>
        )}
      </div>
      {!failed && (
        <div className="grid gap-3 border-t border-line bg-surface px-4 pt-3 pb-[calc(14px+env(safe-area-inset-bottom))] lg:mx-auto lg:w-full lg:max-w-xl lg:border-x">
          <p aria-live="polite" className="min-h-[2.9rem]">
            <b className="block truncate">{!covered ? `Outside ${CITY.state}` : known ? known.name : "Finding the name…"}</b>
            <small className="block text-[0.8rem] text-muted">{!covered ? "Move the map until the pin is inside the dashed line." : known ? known.area : "Move the map to put the pin on the exact spot."}</small>
          </p>
          <Button
            size="lg"
            block
            disabled={!covered || choosing}
            onClick={async () => {
              setChoosing(true);
              onPick(known ?? (await placeFromPin(spot, about)));
            }}
          >
            {choosing ? "One moment…" : "Choose this spot"}
          </Button>
        </div>
      )}
    </div>,
    document.body,
  );
}
