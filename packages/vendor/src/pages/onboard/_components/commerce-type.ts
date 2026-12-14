import type {
  CommerceConfig,
  CommerceType,
  LocationDeliveryArea,
  OrderStatusConfig,
} from "./types";

export const ORDER_STATUS_DISPLAY_NAME_REQUIRED_MESSAGE =
  "Display name is required for enabled order statuses";

export function isDeliveryAreaValid(area: LocationDeliveryArea): boolean {
  if (!area.area_name.trim()) return false;
  switch (area.area_type) {
    case "all":
      return true;
    case "radius":
      return (
        typeof area.center_lat === "number" &&
        Number.isFinite(area.center_lat) &&
        typeof area.center_lng === "number" &&
        Number.isFinite(area.center_lng) &&
        typeof area.radius_km === "number" &&
        Number.isFinite(area.radius_km) &&
        area.radius_km > 0 &&
        area.radius_km <= 500
      );
    case "polygon": {
      const ring = area.polygon?.coordinates?.[0];
      return Array.isArray(ring) && ring.length >= 3;
    }
    case "pincodes":
      return Array.isArray(area.postal_codes) && area.postal_codes.length > 0;
    default:
      return false;
  }
}

export function formatDeliveryAreaCoverage(area: LocationDeliveryArea): string {
  switch (area.area_type) {
    case "radius":
      return `Radius · ${area.radius_km ?? 0} km`;
    case "polygon": {
      const ring = area.polygon?.coordinates?.[0] ?? [];
      const count =
        ring.length > 1 &&
        ring[0][0] === ring[ring.length - 1][0] &&
        ring[0][1] === ring[ring.length - 1][1]
          ? ring.length - 1
          : ring.length;
      return `Polygon · ${count} pts`;
    }
    case "pincodes": {
      const n = area.postal_codes?.length ?? 0;
      return `Pincodes · ${n}`;
    }
    case "all":
      return "Nationwide";
    default:
      return "Custom";
  }
}

export function isLocationFulfillmentValid(value: {
  commerceType: CommerceType;
  fulfillmentMethods: string[];
  deliveryAreas: LocationDeliveryArea[];
}): boolean {
  if (!value.commerceType) return false;
  if (value.fulfillmentMethods.length === 0) return false;
  const needsArea =
    value.commerceType === "local-delivery"
      ? value.fulfillmentMethods.includes("delivery")
      : value.fulfillmentMethods.includes("shipping");
  if (needsArea) {
    if (value.deliveryAreas.length === 0) return false;
    if (!value.deliveryAreas.every(isDeliveryAreaValid)) return false;
  }
  return true;
}

export function getOrderStatusDisplayNameError(
  status: OrderStatusConfig,
): string | undefined {
  if (!status.active) {
    return undefined;
  }

  if (!status.displayName.trim()) {
    return ORDER_STATUS_DISPLAY_NAME_REQUIRED_MESSAGE;
  }

  return undefined;
}

export function isCommerceTypeValid(data: CommerceConfig) {
  if (data.orderStatuses.length === 0) return false;

  const hasInvalidActiveDisplayName = data.orderStatuses.some(
    (status) => getOrderStatusDisplayNameError(status) !== undefined,
  );

  if (hasInvalidActiveDisplayName) return false;

  return true;
}
