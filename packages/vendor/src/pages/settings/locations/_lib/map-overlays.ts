import type { BranchArea } from "./branch-logic";

/** Read-only things drawn on a branch map: other areas, branch pins, pincode dots. */
export type MapContext = {
  areas: Array<{ area: BranchArea; tone: "live" | "muted" }>;
  branches: Array<{ id: string; name: string; lat: number; lng: number; tone: "selected" | "live" | "muted" }>;
  pincodes: Array<{ code: string; lat: number; lng: number; covered: boolean; requested: boolean }>;
};

const TONES = {
  live: { fill: "#2563EB", fillOpacity: 0.12, stroke: "#2563EB", strokeOpacity: 0.9 },
  muted: { fill: "#64748B", fillOpacity: 0.06, stroke: "#94A3B8", strokeOpacity: 0.8 },
} as const;

/**
 * Draws a MapContext on a Google map and returns a cleanup that removes it.
 * Calls `onBranchClick` with a branch id when its pin is clicked.
 */
export function drawMapContext(
  map: google.maps.Map,
  context: MapContext,
  onBranchClick?: (id: string) => void
): () => void {
  const g = window.google.maps;
  const drawn: Array<{ setMap(map: google.maps.Map | null): void }> = [];

  for (const { area, tone } of context.areas) {
    const t = TONES[tone];
    const style = {
      map,
      clickable: false,
      fillColor: t.fill,
      fillOpacity: t.fillOpacity,
      strokeColor: t.stroke,
      strokeOpacity: t.strokeOpacity,
      strokeWeight: tone === "live" ? 2 : 1,
    };
    if (
      area.area_type === "radius" &&
      typeof area.center_lat === "number" &&
      typeof area.center_lng === "number" &&
      typeof area.radius_km === "number"
    ) {
      drawn.push(
        new g.Circle({ ...style, center: { lat: area.center_lat, lng: area.center_lng }, radius: area.radius_km * 1000 })
      );
    } else if (area.area_type === "polygon" && area.polygon?.coordinates?.[0]?.length) {
      drawn.push(
        new g.Polygon({
          ...style,
          paths: area.polygon.coordinates[0].map(([lng, lat]) => ({ lat, lng })),
        })
      );
    }
  }

  for (const p of context.pincodes) {
    drawn.push(
      new g.Marker({
        map,
        position: { lat: p.lat, lng: p.lng },
        title: p.code,
        zIndex: 1,
        icon: {
          path: g.SymbolPath.CIRCLE,
          scale: p.requested ? 5 : 3.5,
          fillColor: p.covered ? "#2563EB" : "#A1A1AA",
          fillOpacity: 1,
          strokeColor: p.requested ? "#F59E0B" : "#FFFFFF",
          strokeWeight: p.requested ? 2 : 1,
        },
      })
    );
  }

  for (const b of context.branches) {
    const marker = new g.Marker({
      map,
      position: { lat: b.lat, lng: b.lng },
      title: b.name,
      zIndex: b.tone === "selected" ? 3 : 2,
      label: { text: b.name, fontSize: "11px", fontWeight: "600", color: b.tone === "muted" ? "#52525B" : "#18181B" },
      icon: {
        path: g.SymbolPath.CIRCLE,
        scale: b.tone === "selected" ? 9 : 7,
        fillColor: b.tone === "selected" ? "#18181B" : b.tone === "live" ? "#FFFFFF" : "#F4F4F5",
        fillOpacity: 1,
        strokeColor: "#18181B",
        strokeWeight: 1.5,
        labelOrigin: new g.Point(0, 3.2),
      },
    });
    if (onBranchClick) marker.addListener("click", () => onBranchClick(b.id));
    drawn.push(marker);
  }

  return () => drawn.forEach((d) => d.setMap(null));
}

/** Fit the map to the branch pins (and pincodes when there are no pins). */
export function fitMapContext(map: google.maps.Map, context: MapContext) {
  const g = window.google.maps;
  const points = context.branches.length
    ? context.branches.map((b) => ({ lat: b.lat, lng: b.lng }))
    : context.pincodes.map((p) => ({ lat: p.lat, lng: p.lng }));
  if (!points.length) return;
  const bounds = new g.LatLngBounds();
  points.forEach((p) => bounds.extend(p));
  for (const { area } of context.areas) {
    if (area.area_type === "radius" && typeof area.center_lat === "number" && typeof area.center_lng === "number") {
      const km = area.radius_km ?? 0;
      bounds.extend({ lat: area.center_lat + km / 111, lng: area.center_lng });
      bounds.extend({ lat: area.center_lat - km / 111, lng: area.center_lng });
    }
  }
  map.fitBounds(bounds, 32);
}
