import { describe, expect, it } from "bun:test";

import {
  isCommerceTypeValid,
  isLocationFulfillmentValid,
} from "../commerce-type";
import {
  mapApiLocationToCentre,
  mapFulfillmentCentreToLocationPayload,
} from "../onboarding-mappers";
import type { CommerceConfig, FulfillmentCentre } from "../types";

describe("per-location commerce & Area Sense validation", () => {
  it("requires commerceType and at least one fulfillment method", () => {
    expect(
      isLocationFulfillmentValid({
        commerceType: "",
        fulfillmentMethods: [],
        deliveryAreas: [],
      }),
    ).toBe(false);

    expect(
      isLocationFulfillmentValid({
        commerceType: "local-delivery",
        fulfillmentMethods: [],
        deliveryAreas: [],
      }),
    ).toBe(false);
  });

  it("allows pickup-only without Area Sense areas", () => {
    expect(
      isLocationFulfillmentValid({
        commerceType: "local-delivery",
        fulfillmentMethods: ["pickup"],
        deliveryAreas: [],
      }),
    ).toBe(true);

    expect(
      isLocationFulfillmentValid({
        commerceType: "ecommerce-shipping",
        fulfillmentMethods: ["pickup"],
        deliveryAreas: [],
      }),
    ).toBe(true);
  });

  it("requires at least one Area Sense zone when delivery or shipping is selected and supports multiple zones", () => {
    expect(
      isLocationFulfillmentValid({
        commerceType: "local-delivery",
        fulfillmentMethods: ["delivery", "pickup"],
        deliveryAreas: [],
      }),
    ).toBe(false);

    expect(
      isLocationFulfillmentValid({
        commerceType: "local-delivery",
        fulfillmentMethods: ["delivery", "pickup"],
        deliveryAreas: [
          { area_sense_id: "101", area_name: "KX Attingal 5km" },
          { area_sense_id: "102", area_name: "KX Varkala 5km" },
        ],
      }),
    ).toBe(true);

    expect(
      isLocationFulfillmentValid({
        commerceType: "ecommerce-shipping",
        fulfillmentMethods: ["shipping"],
        deliveryAreas: [],
      }),
    ).toBe(false);
  });

  it("maps per-location commerce, fulfillment methods, and multiple Area Sense zones round-trip", () => {
    const centre: FulfillmentCentre = {
      id: "sloc_1",
      name: "KX Pharma Attingal",
      address: "Main Road",
      city: "Attingal",
      state: "Kerala",
      country: "India",
      pinCode: "695101",
      active: true,
      lat: 8.696,
      lng: 76.815,
      commerceType: "local-delivery",
      fulfillmentMethods: ["delivery", "pickup"],
      deliveryAreas: [
        { area_sense_id: "101", area_name: "KX Attingal 5km" },
        { area_sense_id: "102", area_name: "KX Attingal North" },
      ],
    };

    const payload = mapFulfillmentCentreToLocationPayload(centre);
    expect(payload.commerce_type).toBe("local_delivery");
    expect(payload.fulfillment_methods).toEqual(["delivery", "pickup"]);
    expect(payload.delivery_areas).toEqual([
      { area_sense_id: "101", area_name: "KX Attingal 5km" },
      { area_sense_id: "102", area_name: "KX Attingal North" },
    ]);

    const restored = mapApiLocationToCentre({
      id: "sloc_1",
      name: payload.name,
      is_active: true,
      latitude: payload.latitude,
      longitude: payload.longitude,
      commerce_type: payload.commerce_type,
      fulfillment_methods: payload.fulfillment_methods,
      delivery_areas: payload.delivery_areas,
      address: payload.address,
    });
    expect(restored.commerceType).toBe("local-delivery");
    expect(restored.fulfillmentMethods).toEqual(["delivery", "pickup"]);
    expect(restored.deliveryAreas).toHaveLength(2);
  });

  it("step 2 validation checks order statuses only (no longer requires store-level commerce type)", () => {
    const step2: CommerceConfig = {
      commerceType: "",
      localFulfillment: [],
      ecomFulfillment: [],
      deliveryArea: "",
      deliveryAreaName: "",
      orderStatuses: [
        {
          id: "order-placed",
          label: "Order placed",
          required: true,
          color: "#2563EB",
          displayName: "Order placed",
          active: true,
        },
      ],
    };
    expect(isCommerceTypeValid(step2)).toBe(true);
  });
});
