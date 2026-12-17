import { useEffect, useRef, useState } from "react";

import { loadGoogleMaps } from "@/lib/google-maps";
import type { GeoJsonPolygon } from "../types";
import {
  drawMapContext,
  type MapContext,
} from "../../../settings/locations/_lib/map-overlays";

const DEFAULT_CENTER = { lat: 8.5241, lng: 76.9366 };

type NativeDeliveryZoneMapProps = {
  mode: "radius" | "polygon";
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  polygon: GeoJsonPolygon | null;
  onRadiusChange?: (next: {
    center_lat: number;
    center_lng: number;
    radius_km: number;
  }) => void;
  onPolygonChange?: (next: GeoJsonPolygon | null) => void;
  /** Read-only surroundings: other branches' areas, branch pins, pincode dots. */
  context?: MapContext;
  /** Tailwind height class for the map box. */
  heightClassName?: string;
};

function stripClosingVertex(ring: number[][]): number[][] {
  if (
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
  ) {
    return ring.slice(0, -1);
  }
  return ring;
}

function verticesToGeoJson(vertices: Array<{ lat: number; lng: number }>): GeoJsonPolygon | null {
  if (vertices.length < 3) return null;
  const ring = vertices.map((v) => [
    Number(v.lng.toFixed(6)),
    Number(v.lat.toFixed(6)),
  ]);
  ring.push([ring[0][0], ring[0][1]]);
  return { type: "Polygon", coordinates: [ring] };
}

/**
 * Interactive Google Maps canvas for editing a native `radius` circle or
 * custom `polygon` delivery area. Uses Google Maps' built-in editable Circle
 * and Polygon overlays (zero deprecated DrawingManager dependency).
 */
export function NativeDeliveryZoneMap({
  mode,
  centerLat,
  centerLng,
  radiusKm,
  polygon,
  onRadiusChange,
  onPolygonChange,
  context,
  heightClassName = "h-[240px]",
}: NativeDeliveryZoneMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const circleRef = useRef<google.maps.Circle | null>(null);
  const polygonRef = useRef<google.maps.Polygon | null>(null);
  const markersRef = useRef<google.maps.Marker[]>([]);
  const clickListenerRef = useRef<google.maps.MapsEventListener | null>(null);
  const suppressSyncRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  // Track open vertices locally during polygon drawing (< 3 points can't yet be a closed GeoJSON Polygon).
  const [draftVertices, setDraftVertices] = useState<
    Array<{ lat: number; lng: number }>
  >(() => {
    const ring = polygon?.coordinates?.[0];
    if (!ring?.length) return [];
    return stripClosingVertex(ring).map(([lng, lat]) => ({ lat, lng }));
  });

  const onRadiusChangeRef = useRef(onRadiusChange);
  onRadiusChangeRef.current = onRadiusChange;
  const onPolygonChangeRef = useRef(onPolygonChange);
  onPolygonChangeRef.current = onPolygonChange;

  // Sync external polygon reset (e.g. opening edit for another zone).
  useEffect(() => {
    if (suppressSyncRef.current) {
      suppressSyncRef.current = false;
      return;
    }
    const ring = polygon?.coordinates?.[0];
    if (!ring?.length) {
      setDraftVertices([]);
    } else {
      setDraftVertices(
        stripClosingVertex(ring).map(([lng, lat]) => ({ lat, lng })),
      );
    }
  }, [polygon]);

  // Initialize Google Map once.
  useEffect(() => {
    let cancelled = false;
    const el = containerRef.current;
    if (!el) return;

    loadGoogleMaps()
      .then((maps) => {
        if (cancelled || !containerRef.current) return;
        const initLat = Number.isFinite(centerLat)
          ? centerLat
          : DEFAULT_CENTER.lat;
        const initLng = Number.isFinite(centerLng)
          ? centerLng
          : DEFAULT_CENTER.lng;
        const map = new maps.Map(containerRef.current, {
          center: { lat: initLat, lng: initLng },
          zoom: 12,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
        });
        mapRef.current = map;
        setMapReady(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setMapError(
            err instanceof Error ? err.message : "Could not load Google Maps",
          );
        }
      });

    return () => {
      cancelled = true;
      circleRef.current?.setMap(null);
      polygonRef.current?.setMap(null);
      markersRef.current.forEach((m) => m.setMap(null));
      clickListenerRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Render & sync Radius Circle overlay.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    if (mode !== "radius") {
      circleRef.current?.setMap(null);
      circleRef.current = null;
      return;
    }

    const lat = Number.isFinite(centerLat) ? centerLat : DEFAULT_CENTER.lat;
    const lng = Number.isFinite(centerLng) ? centerLng : DEFAULT_CENTER.lng;
    const meters = Math.max(100, (Number.isFinite(radiusKm) ? radiusKm : 5) * 1000);

    if (!circleRef.current) {
      const circle = new window.google.maps.Circle({
        map,
        center: { lat, lng },
        radius: meters,
        editable: true,
        draggable: true,
        fillColor: "#2563EB",
        fillOpacity: 0.16,
        strokeColor: "#2563EB",
        strokeWeight: 2,
      });

      const emit = () => {
        const c = circle.getCenter();
        if (!c) return;
        const nextKm = Math.max(
          0.1,
          Math.min(500, Math.round((circle.getRadius() / 1000) * 10) / 10),
        );
        onRadiusChangeRef.current?.({
          center_lat: Number(c.lat().toFixed(6)),
          center_lng: Number(c.lng().toFixed(6)),
          radius_km: nextKm,
        });
      };

      circle.addListener("radius_changed", emit);
      circle.addListener("center_changed", emit);
      circleRef.current = circle;
      const bounds = circle.getBounds();
      if (bounds) map.fitBounds(bounds);
    } else {
      const c = circleRef.current.getCenter();
      const currLat = c?.lat() ?? 0;
      const currLng = c?.lng() ?? 0;
      if (Math.abs(currLat - lat) > 1e-5 || Math.abs(currLng - lng) > 1e-5) {
        circleRef.current.setCenter({ lat, lng });
        map.panTo({ lat, lng });
      }
      if (Math.abs(circleRef.current.getRadius() - meters) > 25) {
        circleRef.current.setRadius(meters);
      }
    }
  }, [mapReady, mode, centerLat, centerLng, radiusKm]);

  // Render & sync Polygon overlay + click-to-add-vertex.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    clickListenerRef.current?.remove();
    clickListenerRef.current = null;
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];
    polygonRef.current?.setMap(null);
    polygonRef.current = null;

    if (mode !== "polygon") {
      return;
    }

    const emitVertices = (next: Array<{ lat: number; lng: number }>) => {
      suppressSyncRef.current = true;
      setDraftVertices(next);
      onPolygonChangeRef.current?.(verticesToGeoJson(next));
    };

    clickListenerRef.current = map.addListener(
      "click",
      (e: google.maps.MapMouseEvent) => {
        if (!e.latLng) return;
        emitVertices([
          ...draftVertices,
          { lat: e.latLng.lat(), lng: e.latLng.lng() },
        ]);
      },
    );

    if (draftVertices.length >= 3) {
      const poly = new window.google.maps.Polygon({
        map,
        paths: draftVertices,
        editable: true,
        draggable: false,
        fillColor: "#2563EB",
        fillOpacity: 0.18,
        strokeColor: "#2563EB",
        strokeWeight: 2,
      });

      const syncFromPath = () => {
        const path = poly.getPath();
        const next: Array<{ lat: number; lng: number }> = [];
        for (let i = 0; i < path.getLength(); i++) {
          const pt = path.getAt(i);
          next.push({ lat: pt.lat(), lng: pt.lng() });
        }
        emitVertices(next);
      };

      const path = poly.getPath();
      path.addListener("set_at", syncFromPath);
      path.addListener("insert_at", syncFromPath);
      path.addListener("remove_at", syncFromPath);
      polygonRef.current = poly;
    } else {
      markersRef.current = draftVertices.map(
        (v, idx) =>
          new window.google.maps.Marker({
            map,
            position: v,
            label: String(idx + 1),
          }),
      );
    }
  }, [mapReady, mode, draftVertices]);

  // Draw the read-only surroundings under the editable shape.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !context) return;
    return drawMapContext(map, context);
  }, [mapReady, context]);

  if (mapError) {
    return (
      <div className="rounded-md border border-dashed border-border-secondary bg-bg-secondary px-4 py-3 text-xs text-text-tertiary">
        Map preview unavailable ({mapError}). You can still configure exact
        coordinates and radius below.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={`relative ${heightClassName} w-full overflow-hidden rounded-md border border-border-secondary`}>
        <div ref={containerRef} className="h-full w-full" />
      </div>
      {mode === "polygon" && (
        <div className="flex items-center justify-between gap-2 text-xs text-text-tertiary">
          <span>
            {draftVertices.length < 3
              ? `Click on the map to place boundary points (${draftVertices.length}/3 minimum).`
              : `${draftVertices.length} boundary points — click map to add points or drag handles to reshape.`}
          </span>
          <div className="flex items-center gap-2">
            {draftVertices.length > 0 && (
              <button
                type="button"
                className="font-medium text-text-secondary hover:underline"
                onClick={() => {
                  const next = draftVertices.slice(0, -1);
                  suppressSyncRef.current = true;
                  setDraftVertices(next);
                  onPolygonChange?.(verticesToGeoJson(next));
                }}
              >
                Undo point
              </button>
            )}
            {draftVertices.length > 0 && (
              <button
                type="button"
                className="font-medium text-red-600 hover:underline"
                onClick={() => {
                  suppressSyncRef.current = true;
                  setDraftVertices([]);
                  onPolygonChange?.(null);
                }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
