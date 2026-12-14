import {
  ArchiveBox,
  Buildings,
  MapPin,
  PencilSquare,
  Trash,
} from "@medusajs/icons";
import {
  Badge,
  Container,
  StatusBadge,
  Switch,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { ActionMenu } from "@components/common/action-menu";
import { LinkButton } from "@components/common/link-button";
import {
  stockLocationsQueryKeys,
  useDeleteStockLocation,
} from "@hooks/api/stock-locations";
import { storeOnboardingLocationsQueryKeys } from "@hooks/api/store-onboarding-locations";
import { getFormattedAddress } from "@lib/addresses";
import { queryClient } from "@lib/query-client";
import { formatDeliveryAreaCoverage } from "@pages/onboard/_components/commerce-type";
import type { DeliveryAreaType } from "@pages/onboard/_components/types";
import { FulfillmentSetType } from "@pages/settings/locations/_common/constants";
import { HttpTypes } from "@mercurjs/types";
import {
  deleteStoreLocation,
  updateStoreLocation,
  type StoreDeliveryArea,
  type StoreLocationRow,
} from "@/services/storeServices";

const VALID_AREA_TYPES = new Set<DeliveryAreaType>([
  "radius",
  "polygon",
  "pincodes",
  "all",
]);

const formatCommerceModelLabel = (value?: string | null): string | null => {
  if (value === "local_delivery") return "Local delivery";
  if (value === "ecommerce_shipping") return "Ecommerce shipping";
  return null;
};

const formatFulfillmentMethodLabel = (method: string): string => {
  if (method === "delivery") return "Delivery";
  if (method === "shipping") return "Shipping";
  if (method === "pickup") return "Pick-up";
  return method;
};

const formatAreaBadge = (area: StoreDeliveryArea): string => {
  const areaType =
    area.area_type && VALID_AREA_TYPES.has(area.area_type as DeliveryAreaType)
      ? (area.area_type as DeliveryAreaType)
      : "radius";
  return formatDeliveryAreaCoverage({
    id: area.id,
    area_name: area.area_name,
    area_type: areaType,
    is_active: area.is_active !== false,
    center_lat: area.center_lat ?? null,
    center_lng: area.center_lng ?? null,
    radius_km: area.radius_km ?? null,
    polygon: area.polygon ?? null,
    postal_codes: area.postal_codes ?? null,
  });
};

type LocationProps = {
  location: HttpTypes.VendorStockLocationResponse["stock_location"];
  detail?: StoreLocationRow;
  sellerId?: string;
};

function LocationListItem({ location, detail, sellerId }: LocationProps) {
  const { t } = useTranslation();
  const prompt = usePrompt();

  const { mutateAsync: deletePlainLocation } = useDeleteStockLocation(
    location.id,
  );

  const invalidateLocationQueries = () => {
    queryClient.invalidateQueries({
      queryKey: stockLocationsQueryKeys.lists(),
    });
    queryClient.invalidateQueries({
      queryKey: stockLocationsQueryKeys.detail(location.id),
    });
    queryClient.invalidateQueries({
      queryKey: storeOnboardingLocationsQueryKeys.lists(),
    });
    if (sellerId) {
      queryClient.invalidateQueries({
        queryKey: ["store-onboarding-locations", sellerId],
      });
      queryClient.invalidateQueries({
        queryKey: ["store-delivery-areas", sellerId],
      });
    }
  };

  const toggleActiveMutation = useMutation({
    mutationFn: (nextActive: boolean) =>
      updateStoreLocation(sellerId!, location.id, { is_active: nextActive }),
    onSuccess: (_res, nextActive) => {
      invalidateLocationQueries();
      toast.success(
        nextActive
          ? `${location.name} is now active`
          : `${location.name} paused`,
      );
    },
    onError: (e: Error) => {
      toast.error(e.message || "Failed to update location status");
    },
  });

  const handleDelete = async () => {
    const result = await prompt({
      title: t("general.areYouSure"),
      description: t("stockLocations.delete.confirmation", {
        name: location.name,
      }),
      confirmText: t("actions.remove"),
      cancelText: t("actions.cancel"),
    });

    if (!result) {
      return;
    }

    if (sellerId) {
      try {
        await deleteStoreLocation(sellerId, location.id);
        invalidateLocationQueries();
        toast.success(`Location "${location.name}" removed`);
      } catch (e) {
        toast.error(
          e instanceof Error ? e.message : "Failed to remove location",
        );
      }
      return;
    }

    await deletePlainLocation(undefined, {
      onSuccess: () => {
        toast.success(`Location "${location.name}" removed`);
      },
      onError: (e) => {
        toast.error(e.message);
      },
    });
  };

  const isActive = detail ? detail.is_active !== false : true;
  const commerceLabel = formatCommerceModelLabel(detail?.commerce_type);
  const methods: string[] = detail?.fulfillment_methods?.length
    ? detail.fulfillment_methods
    : [
        ...(location.fulfillment_sets?.some(
          (f) => f.type === FulfillmentSetType.Shipping,
        )
          ? ["shipping"]
          : []),
        ...(location.fulfillment_sets?.some(
          (f) => f.type === FulfillmentSetType.Pickup,
        )
          ? ["pickup"]
          : []),
      ];

  const needsDeliveryZone =
    methods.includes("delivery") || methods.includes("shipping");
  const activeAreas = (detail?.delivery_areas ?? []).filter(
    (a) => a.is_active !== false,
  );
  const hasPin =
    detail != null &&
    typeof detail.latitude === "number" &&
    typeof detail.longitude === "number";
  const pinMissing = detail != null && !hasPin;

  return (
    <Container
      className={`flex flex-col divide-y p-0 transition-opacity ${
        !isActive ? "opacity-70" : ""
      }`}
    >
      <div className="px-6 py-4">
        <div className="flex flex-row items-center justify-between gap-x-4">
          <div className="shadow-borders-base flex size-7 shrink-0 items-center justify-center rounded-md">
            <div className="bg-ui-bg-field flex size-6 items-center justify-center rounded-[4px]">
              <Buildings className="text-ui-fg-subtle" />
            </div>
          </div>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-2">
              <Text weight="plus" className="truncate">
                {location.name}
              </Text>
              {detail && (
                <StatusBadge color={isActive ? "green" : "grey"}>
                  {isActive ? "Active" : "Paused"}
                </StatusBadge>
              )}
            </div>
            <Text className="text-ui-fg-subtle txt-small truncate">
              {getFormattedAddress({
                address: {
                  company: location.address?.company,
                  address_1: location.address?.address_1,
                  address_2: location.address?.address_2,
                  city: location.address?.city,
                  postal_code: location.address?.postal_code,
                  province: location.address?.province,
                  country_code: location.address?.country_code,
                },
              }).join(", ")}
            </Text>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {sellerId && detail && (
              <Switch
                size="small"
                checked={isActive}
                disabled={toggleActiveMutation.isPending}
                onCheckedChange={(checked) =>
                  toggleActiveMutation.mutate(Boolean(checked))
                }
                aria-label={`Toggle ${location.name} active status`}
              />
            )}
            <ActionMenu
              groups={[
                {
                  actions: [
                    {
                      label: t("actions.edit"),
                      icon: <PencilSquare />,
                      to: `/settings/locations/${location.id}/edit`,
                    },
                    {
                      label: t("stockLocations.edit.viewInventory"),
                      icon: <ArchiveBox />,
                      to: `/inventory?location_id=${location.id}`,
                    },
                  ],
                },
                {
                  actions: [
                    {
                      label: t("actions.delete"),
                      icon: <Trash />,
                      onClick: handleDelete,
                    },
                  ],
                },
              ]}
            />
            <div className="bg-ui-border-strong h-[12px] w-[1px]" />
            <LinkButton to={`/settings/locations/${location.id}`}>
              {t("actions.viewDetails")}
            </LinkButton>
          </div>
        </div>
      </div>

      <div className="bg-ui-bg-subtle/40 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {commerceLabel ? (
            <Badge size="2xsmall" color="blue">
              {commerceLabel}
            </Badge>
          ) : detail ? (
            <Badge size="2xsmall" color="grey">
              Not configured
            </Badge>
          ) : null}

          {methods.length > 0 ? (
            methods.map((method) => (
              <Badge key={method} size="2xsmall" color="grey">
                {formatFulfillmentMethodLabel(method)}
              </Badge>
            ))
          ) : detail ? (
            <Text size="xsmall" className="text-ui-fg-muted">
              No fulfillment methods
            </Text>
          ) : null}

          {detail && activeAreas.length === 1 && (
            <Text size="xsmall" className="text-ui-fg-subtle">
              · {activeAreas[0].area_name} ({formatAreaBadge(activeAreas[0])})
            </Text>
          )}
          {detail && activeAreas.length > 1 && (
            <Text
              size="xsmall"
              className="text-ui-fg-subtle"
              title={activeAreas.map((a) => a.area_name).join(", ")}
            >
              · {activeAreas.length} active zones
            </Text>
          )}
          {detail && needsDeliveryZone && activeAreas.length === 0 && (
            <StatusBadge color="orange">No delivery zone</StatusBadge>
          )}
        </div>

        {hasPin && detail && (
          <span
            className="text-ui-fg-subtle inline-flex items-center gap-1 text-xs"
            title={`Lat ${detail.latitude!.toFixed(5)}, Lng ${detail.longitude!.toFixed(5)}`}
          >
            <MapPin className="size-3.5" />
            Pinned
          </span>
        )}
        {pinMissing && <StatusBadge color="orange">Pin missing</StatusBadge>}
      </div>
    </Container>
  );
}

export default LocationListItem;
