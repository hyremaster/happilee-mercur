import { Button, Container, Heading, Text, toast } from "@medusajs/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { useMe } from "@hooks/api/members";
import { stockLocationsQueryKeys } from "@hooks/api/stock-locations";
import { queryClient } from "@lib/query-client";
import {
  isLocationFulfillmentValid,
  LocationFulfillmentFields,
} from "@pages/onboard/_components/shared/location-fulfillment-fields";
import type {
  CommerceType,
  DeliveryAreaType,
  LocationDeliveryArea,
} from "@pages/onboard/_components/types";
import {
  getStoreLocations,
  updateStoreLocation,
} from "@/services/storeServices";

const VALID_TYPES = new Set<DeliveryAreaType>([
  "radius",
  "polygon",
  "pincodes",
  "all",
]);

const fromApiCommerceType = (value?: string | null): CommerceType => {
  if (value === "local_delivery") return "local-delivery";
  if (value === "ecommerce_shipping") return "ecommerce-shipping";
  return "";
};

const toApiCommerceType = (value: CommerceType): string | null => {
  if (value === "local-delivery") return "local_delivery";
  if (value === "ecommerce-shipping") return "ecommerce_shipping";
  return null;
};

/**
 * Per-location commerce model, fulfillment methods (Delivery/Shipping & Pick-up),
 * and native delivery areas on the Location detail page.
 */
export const LocationCommerceSection = ({
  locationId,
}: {
  locationId: string;
}) => {
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;

  const { data, isPending } = useQuery({
    queryKey: ["store-onboarding-locations", sellerId ?? ""],
    enabled: !!sellerId,
    queryFn: () => getStoreLocations(sellerId!),
  });

  const currentLocation = useMemo(
    () => (data?.locations ?? []).find((l) => l.id === locationId),
    [data, locationId],
  );

  const [commerceType, setCommerceType] = useState<CommerceType>("");
  const [fulfillmentMethods, setFulfillmentMethods] = useState<string[]>([]);
  const [deliveryAreas, setDeliveryAreas] = useState<LocationDeliveryArea[]>([]);
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    if (!currentLocation) return;
    setCommerceType(fromApiCommerceType(currentLocation.commerce_type));
    setFulfillmentMethods([...(currentLocation.fulfillment_methods ?? [])]);
    setDeliveryAreas(
      (currentLocation.delivery_areas ?? []).map((a) => ({
        id: a.id,
        area_name: a.area_name,
        area_type:
          a.area_type && VALID_TYPES.has(a.area_type as DeliveryAreaType)
            ? (a.area_type as DeliveryAreaType)
            : "radius",
        is_active: a.is_active !== false,
        center_lat: a.center_lat ?? null,
        center_lng: a.center_lng ?? null,
        radius_km: a.radius_km ?? null,
        polygon: a.polygon ?? null,
        postal_codes: a.postal_codes ?? null,
      })),
    );
    setIsDirty(false);
  }, [currentLocation]);

  const saveMutation = useMutation({
    mutationFn: () =>
      updateStoreLocation(sellerId!, locationId, {
        commerce_type: toApiCommerceType(commerceType),
        fulfillment_methods: fulfillmentMethods,
        delivery_areas: deliveryAreas,
      }),
    onSuccess: () => {
      toast.success("Location fulfillment & delivery areas saved");
      setIsDirty(false);
      if (sellerId) {
        queryClient.invalidateQueries({
          queryKey: ["store-onboarding-locations", sellerId],
        });
        queryClient.invalidateQueries({
          queryKey: ["store-delivery-areas", sellerId],
        });
      }
      queryClient.invalidateQueries({
        queryKey: stockLocationsQueryKeys.detail(locationId),
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!sellerId) {
    return null;
  }

  const isValid = isLocationFulfillmentValid({
    commerceType,
    fulfillmentMethods,
    deliveryAreas,
  });

  const defaultCenter =
    typeof currentLocation?.latitude === "number" &&
    typeof currentLocation?.longitude === "number"
      ? { lat: currentLocation.latitude, lng: currentLocation.longitude }
      : null;

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-4 px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">Commerce type &amp; delivery areas</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Configure how this location fulfills orders and define its native
            delivery zones (radius, polygon, or pincodes).
          </Text>
        </div>
        <Button
          size="small"
          disabled={!isDirty || !isValid || saveMutation.isPending}
          isLoading={saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
        >
          Save
        </Button>
      </div>

      <div className="px-6 py-4">
        {isPending ? (
          <Text size="small" className="text-ui-fg-subtle">
            Loading fulfillment settings...
          </Text>
        ) : (
          <LocationFulfillmentFields
            commerceType={commerceType}
            fulfillmentMethods={fulfillmentMethods}
            deliveryAreas={deliveryAreas}
            defaultCenter={defaultCenter}
            defaultName={currentLocation?.name ?? ""}
            onChange={(patch) => {
              if (patch.commerceType !== undefined) {
                setCommerceType(patch.commerceType);
              }
              if (patch.fulfillmentMethods !== undefined) {
                setFulfillmentMethods(patch.fulfillmentMethods);
              }
              if (patch.deliveryAreas !== undefined) {
                setDeliveryAreas(patch.deliveryAreas);
              }
              setIsDirty(true);
            }}
          />
        )}
      </div>
    </Container>
  );
};
