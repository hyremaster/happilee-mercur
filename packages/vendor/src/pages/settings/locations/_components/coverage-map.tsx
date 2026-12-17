import { Text } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { loadGoogleMaps } from "@/lib/google-maps";

import { drawMapContext, fitMapContext, type MapContext } from "../_lib/map-overlays";

/** Read-only map of every branch's delivery area, pins and nearby pincodes. */
export const CoverageMap = ({
  context,
  onBranchClick,
  className = "h-[420px]",
}: {
  context: MapContext;
  onBranchClick?: (id: string) => void;
  className?: string;
}) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const fitted = useRef(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps()
      .then((maps) => {
        if (cancelled || !ref.current) return;
        mapRef.current = new maps.Map(ref.current, {
          center: { lat: 20.6, lng: 78.9 },
          zoom: 5,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
          clickableIcons: false,
        });
        setReady(true);
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const cleanup = drawMapContext(map, context, onBranchClick);
    if (!fitted.current && (context.branches.length || context.pincodes.length)) {
      fitMapContext(map, context);
      fitted.current = true;
    }
    return cleanup;
  }, [ready, context, onBranchClick]);

  if (error) {
    return (
      <div className="border-ui-border-base bg-ui-bg-subtle rounded-lg border border-dashed px-4 py-6">
        <Text size="small" className="text-ui-fg-subtle">
          {t("branches.map.unavailable")}
        </Text>
      </div>
    );
  }

  return (
    <div className={`border-ui-border-base w-full overflow-hidden rounded-lg border ${className}`}>
      <div ref={ref} className="h-full w-full" data-testid="branch-coverage-map" />
    </div>
  );
};
