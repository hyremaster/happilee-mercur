import { Text } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { loadGoogleMaps } from "@/lib/google-maps";

const FALLBACK = { lat: 20.6, lng: 78.9 };

/** A map with one draggable pin; clicking the map moves the pin there. */
export const BranchPinMap = ({
  lat,
  lng,
  onChange,
}: {
  lat: number | null;
  lng: number | null;
  onChange: (next: { latitude: number; longitude: number }) => void;
}) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps()
      .then((maps) => {
        if (cancelled || !ref.current) return;
        const has = lat !== null && lng !== null;
        const map = new maps.Map(ref.current, {
          center: has ? { lat, lng } : FALLBACK,
          zoom: has ? 15 : 5,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
          clickableIcons: false,
        });
        const emit = (p: google.maps.LatLng | null | undefined) =>
          p && onChangeRef.current({ latitude: Number(p.lat().toFixed(6)), longitude: Number(p.lng().toFixed(6)) });
        map.addListener("click", (e: google.maps.MapMouseEvent) => emit(e.latLng));
        mapRef.current = map;
        setReady(true);
        markerRef.current = new maps.Marker({ map, draggable: true, visible: has, position: has ? { lat, lng } : FALLBACK });
        markerRef.current.addListener("dragend", () => emit(markerRef.current?.getPosition()));
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      markerRef.current?.setMap(null);
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || !markerRef.current || lat === null || lng === null) return;
    markerRef.current.setVisible(true);
    markerRef.current.setPosition({ lat, lng });
  }, [ready, lat, lng]);

  if (error) {
    return (
      <Text size="small" className="text-ui-fg-subtle">
        {t("branches.map.unavailable")}
      </Text>
    );
  }
  return <div ref={ref} className="border-ui-border-base h-[260px] w-full overflow-hidden rounded-lg border" />;
};
