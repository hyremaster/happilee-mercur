import { describe, expect, it } from "bun:test";

import {
  formatDeliveryAreaCoverage,
  isCommerceTypeValid,
  isDeliveryAreaValid,
  isLocationFulfillmentValid,
} from "../commerce-type";
import {
  mapApiLocationToCentre,
  mapFulfillmentCentreToLocationPayload,
} from "../onboarding-mappers";
import type { CommerceConfig, FulfillmentCentre } from "../types";

describe("native per-location commerce & delivery area validation", () => {
  it("validates radius, polygon, pincodes, and nationwide delivery areas", () => {
    expect(
      isDeliveryAreaValid({
        area_name: "Attingal 5km",
        area_type: "radius",
        center_lat: 8.696,
        center_lng: 76.815,
        radius_km: 5,
      }),
    ).toBe(true);

    expect(
      isDeliveryAreaValid({
        area_name: "Bad radius",
        area_type: "radius",
        center_lat: 8.696,
        center_lng: 76.815,
        radius_km: 0,
      }),
    ).toBe(false);

    expect(
      isDeliveryAreaValid({
        area_name: "City polygon",
        area_type: "polygon",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [76.8, 8.6],
              [76.9, 8.6],
              [76.85, 8.7],
              [76.8, 8.6],
            ],
          ],
        },
      }),
    ).toBe(true);

    expect(
      isDeliveryAreaValid({
        area_name: "Too few points",
        area_type: "polygon",
        polygon: { type: "Polygon", coordinates: [[[76.8, 8.6], [76.9, 8.6]]] },
      }),
    ).toBe(false);

    expect(
      isDeliveryAreaValid({
        area_name: "Kerala pins",
        area_type: "pincodes",
        postal_codes: ["695101", "6950*"],
      }),
    ).toBe(true);

    expect(
      isDeliveryAreaValid({
        area_name: "Empty pins",
        area_type: "pincodes",
        postal_codes: [],
      }),
    ).toBe(false);

    expect(
      isDeliveryAreaValid({
        area_name: "All India",
        area_type: "all",
      }),
    ).toBe(true);
  });

  it("formats coverage labels cleanly", () => {
    expect(
      formatDeliveryAreaCoverage({
        area_name: "A",
        area_type: "radius",
        radius_km: 5,
      }),
    ).toBe("Radius · 5 km");
    expect(
      formatDeliveryAreaCoverage({
        area_name: "B",
        area_type: "pincodes",
        postal_codes: ["695101", "695102"],
      }),
    ).toBe("Pincodes · 2");
    expect(
      formatDeliveryAreaCoverage({
        area_name: "C",
        area_type: "all",
      }),
    ).toBe("Nationwide");
  });

  it("requires valid native zones when delivery/shipping is selected, allows pickup-only", () => {
    expect(
      isLocationFulfillmentValid({
        commerceType: "local-delivery",
        fulfillmentMethods: ["pickup"],
        deliveryAreas: [],
      }),
    ).toBe(true);

    expect(
      isLocationFulfillmentValid({
        commerceType: "local-delivery",
        fulfillmentMethods: ["delivery"],
        deliveryAreas: [],
      }),
    ).toBe(false);

    expect(
      isLocationFulfillmentValid({
        commerceType: "local-delivery",
        fulfillmentMethods: ["delivery", "pickup"],
        deliveryAreas: [
          {
            area_name: "Attingal 5km",
            area_type: "radius",
            center_lat: 8.696,
            center_lng: 76.815,
            radius_km: 5,
          },
        ],
      }),
    ).toBe(true);
  });

  it("maps native delivery areas round-trip in location payloads", () => {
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
        {
          id: "sdarea_1",
          area_name: "KX Attingal 5km",
          area_type: "radius",
          is_active: true,
          center_lat: 8.696,
          center_lng: 76.815,
          radius_km: 5,
        },
        {
          area_name: "Extra Pincodes",
          area_type: "pincodes",
          is_active: true,
          postal_codes: ["695102", "695103"],
        },
      ],
    };

    const payload = mapFulfillmentCentreToLocationPayload(centre);
    expect(payload.commerce_type).toBe("local_delivery");
    expect(payload.delivery_areas).toHaveLength(2);
    expect(payload.delivery_areas[0]).toMatchObject({
      id: "sdarea_1",
      area_type: "radius",
      radius_km: 5,
    });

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
    expect(restored.deliveryAreas).toHaveLength(2);
    expect(restored.deliveryAreas[1]?.postal_codes).toEqual(["695102", "695103"]);
  });

  it("step 2 validation checks order statuses only", () => {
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
