import type {
  CommerceConfig,
  CommerceType,
  LocationDeliveryArea,
  OrderStatusConfig,
} from "./types";

export const ORDER_STATUS_DISPLAY_NAME_REQUIRED_MESSAGE =
  "Display name is required for enabled order statuses";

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
  if (needsArea && value.deliveryAreas.length === 0) return false;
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
