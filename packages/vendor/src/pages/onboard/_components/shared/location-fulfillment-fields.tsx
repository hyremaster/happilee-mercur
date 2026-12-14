import { Edit01, Plus, Trash01, XClose } from "@happilee-app/icons";
import {
  Button,
  CheckboxCard,
  CheckboxCardGroup,
  ExpandableRadioCardSection,
  InputField,
  Textarea,
} from "@happilee-app/ui";
import { type ReactNode, useState } from "react";

import {
  formatDeliveryAreaCoverage,
  isDeliveryAreaValid,
  isLocationFulfillmentValid,
} from "../commerce-type";
import type {
  CommerceType,
  DeliveryAreaType,
  LocationDeliveryArea,
} from "../types";
import { NativeDeliveryZoneMap } from "./native-delivery-zone-map";

export {
  formatDeliveryAreaCoverage,
  isDeliveryAreaValid,
  isLocationFulfillmentValid,
};

const DEFAULT_PIN = { lat: 8.5241, lng: 76.9366 };
const RADIUS_PRESETS = [2, 5, 10, 15, 25] as const;

export function parsePostalCodesInput(raw: string): string[] {
  const seen = new Set<string>();
  for (const token of raw.split(/[\s,;]+/)) {
    const cleaned = token.trim().toUpperCase();
    if (cleaned) seen.add(cleaned);
  }
  return [...seen];
}

export function createDefaultAreaForMode(
  areaType: DeliveryAreaType,
  defaultName: string,
  defaultCenter?: { lat: number; lng: number } | null,
): LocationDeliveryArea {
  const lat =
    typeof defaultCenter?.lat === "number" && Number.isFinite(defaultCenter.lat)
      ? Number(defaultCenter.lat.toFixed(6))
      : DEFAULT_PIN.lat;
  const lng =
    typeof defaultCenter?.lng === "number" && Number.isFinite(defaultCenter.lng)
      ? Number(defaultCenter.lng.toFixed(6))
      : DEFAULT_PIN.lng;

  if (areaType === "radius") {
    return {
      area_name: defaultName ? `${defaultName} 5km` : "5 km delivery zone",
      area_type: "radius",
      is_active: true,
      center_lat: lat,
      center_lng: lng,
      radius_km: 5,
      polygon: null,
      postal_codes: null,
    };
  }
  if (areaType === "polygon") {
    return {
      area_name: defaultName ? `${defaultName} zone` : "Custom delivery zone",
      area_type: "polygon",
      is_active: true,
      center_lat: lat,
      center_lng: lng,
      radius_km: null,
      polygon: null,
      postal_codes: null,
    };
  }
  if (areaType === "all") {
    return {
      area_name: "Nationwide delivery",
      area_type: "all",
      is_active: true,
      center_lat: null,
      center_lng: null,
      radius_km: null,
      polygon: null,
      postal_codes: null,
    };
  }
  return {
    area_name: defaultName ? `${defaultName} pincodes` : "Serviceable pincodes",
    area_type: "pincodes",
    is_active: true,
    center_lat: null,
    center_lng: null,
    radius_km: null,
    polygon: null,
    postal_codes: [],
  };
}

export type DeliveryAreaEditorFieldsProps = {
  value: LocationDeliveryArea;
  defaultCenter?: { lat: number; lng: number } | null;
  allowedTypes?: DeliveryAreaType[];
  onChange: (next: LocationDeliveryArea) => void;
};

const TYPE_LABELS: Record<DeliveryAreaType, string> = {
  radius: "Radius (km)",
  polygon: "Custom polygon",
  pincodes: "Pincode list",
  all: "Nationwide",
};

/**
 * Pure controlled form fields for editing one native delivery area (name, type
 * tabs, interactive Google Map for radius/polygon, or bulk pincode editor).
 * Reused in Onboarding `LocationModal`, `Settings → Locations → Create/Edit`,
 * and `Settings → Locations & Shipping → Delivery areas`.
 */
export function DeliveryAreaEditorFields({
  value,
  defaultCenter,
  allowedTypes = ["radius", "polygon", "pincodes", "all"],
  onChange,
}: DeliveryAreaEditorFieldsProps) {
  const [pincodeDraft, setPincodeDraft] = useState(() =>
    (value.postal_codes ?? []).join(", "),
  );

  const fallbackLat =
    typeof value.center_lat === "number"
      ? value.center_lat
      : typeof defaultCenter?.lat === "number"
        ? defaultCenter.lat
        : DEFAULT_PIN.lat;
  const fallbackLng =
    typeof value.center_lng === "number"
      ? value.center_lng
      : typeof defaultCenter?.lng === "number"
        ? defaultCenter.lng
        : DEFAULT_PIN.lng;

  const switchType = (nextType: DeliveryAreaType) => {
    if (nextType === value.area_type) return;
    if (nextType === "radius") {
      onChange({
        ...value,
        area_type: "radius",
        center_lat: fallbackLat,
        center_lng: fallbackLng,
        radius_km: value.radius_km && value.radius_km > 0 ? value.radius_km : 5,
        polygon: null,
        postal_codes: null,
      });
    } else if (nextType === "polygon") {
      onChange({
        ...value,
        area_type: "polygon",
        center_lat: fallbackLat,
        center_lng: fallbackLng,
        radius_km: null,
        polygon: value.polygon ?? null,
        postal_codes: null,
      });
    } else if (nextType === "pincodes") {
      const codes = value.postal_codes ?? [];
      setPincodeDraft(codes.join(", "));
      onChange({
        ...value,
        area_type: "pincodes",
        center_lat: null,
        center_lng: null,
        radius_km: null,
        polygon: null,
        postal_codes: codes,
      });
    } else {
      onChange({
        ...value,
        area_name: value.area_name.trim() || "Nationwide delivery",
        area_type: "all",
        center_lat: null,
        center_lng: null,
        radius_km: null,
        polygon: null,
        postal_codes: null,
      });
    }
  };

  return (
    <div className="flex flex-col gap-md">
      <InputField
        label="Zone name"
        isRequired
        size="sm"
        placeholder="e.g. Attingal 5km"
        value={value.area_name}
        onChange={(area_name) => onChange({ ...value, area_name })}
      />

      <div className="flex flex-col gap-xs">
        <span className="text-xs font-medium text-text-secondary">
          Coverage type
        </span>
        <div className="flex flex-wrap gap-xs">
          {allowedTypes.map((type) => {
            const active = value.area_type === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => switchType(type)}
                className={`rounded-md border px-md py-xs text-xs font-medium transition-colors ${
                  active
                    ? "border-[var(--colors-brand-600)] bg-[var(--colors-brand-50,#eff6ff)] text-[var(--colors-brand-700,#1d4ed8)]"
                    : "border-border-secondary bg-bg-primary text-text-secondary hover:bg-bg-secondary"
                }`}
              >
                {TYPE_LABELS[type]}
              </button>
            );
          })}
        </div>
      </div>

      {value.area_type === "radius" && (
        <div className="flex flex-col gap-sm">
          <NativeDeliveryZoneMap
            mode="radius"
            centerLat={fallbackLat}
            centerLng={fallbackLng}
            radiusKm={value.radius_km ?? 5}
            polygon={null}
            onRadiusChange={({ center_lat, center_lng, radius_km }) =>
              onChange({
                ...value,
                center_lat,
                center_lng,
                radius_km,
              })
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <div className="flex flex-wrap items-center gap-xs">
              {RADIUS_PRESETS.map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() =>
                    onChange({
                      ...value,
                      center_lat: fallbackLat,
                      center_lng: fallbackLng,
                      radius_km: km,
                    })
                  }
                  className={`rounded-full border px-sm py-xxs text-xs font-medium ${
                    value.radius_km === km
                      ? "border-[var(--colors-brand-600)] bg-[var(--colors-brand-50,#eff6ff)] text-[var(--colors-brand-700,#1d4ed8)]"
                      : "border-border-secondary bg-bg-primary text-text-secondary hover:bg-bg-secondary"
                  }`}
                >
                  {km} km
                </button>
              ))}
            </div>
            {defaultCenter && (
              <button
                type="button"
                className="text-xs font-medium text-text-brand hover:underline"
                onClick={() =>
                  onChange({
                    ...value,
                    center_lat: Number(defaultCenter.lat.toFixed(6)),
                    center_lng: Number(defaultCenter.lng.toFixed(6)),
                  })
                }
              >
                Recenter on branch pin
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-sm">
            <InputField
              label="Radius (km)"
              size="sm"
              value={value.radius_km != null ? String(value.radius_km) : ""}
              onChange={(raw) => {
                const n = Number.parseFloat(raw);
                onChange({
                  ...value,
                  center_lat: fallbackLat,
                  center_lng: fallbackLng,
                  radius_km: Number.isFinite(n) ? n : null,
                });
              }}
            />
            <InputField
              label="Center Lat"
              size="sm"
              value={value.center_lat != null ? String(value.center_lat) : ""}
              onChange={(raw) => {
                const n = Number.parseFloat(raw);
                onChange({
                  ...value,
                  center_lat: Number.isFinite(n) ? n : null,
                });
              }}
            />
            <InputField
              label="Center Lng"
              size="sm"
              value={value.center_lng != null ? String(value.center_lng) : ""}
              onChange={(raw) => {
                const n = Number.parseFloat(raw);
                onChange({
                  ...value,
                  center_lng: Number.isFinite(n) ? n : null,
                });
              }}
            />
          </div>
        </div>
      )}

      {value.area_type === "polygon" && (
        <NativeDeliveryZoneMap
          mode="polygon"
          centerLat={fallbackLat}
          centerLng={fallbackLng}
          radiusKm={5}
          polygon={value.polygon ?? null}
          onPolygonChange={(nextPoly) =>
            onChange({ ...value, polygon: nextPoly })
          }
        />
      )}

      {value.area_type === "pincodes" && (
        <div className="flex flex-col gap-sm">
          <Textarea
            label="Serviceable pincodes (comma or newline separated; supports prefix wildcards like 695*)"
            placeholder="695101, 695102, 6950*"
            rows={3}
            value={pincodeDraft}
            onChange={(raw) => {
              setPincodeDraft(raw);
              onChange({
                ...value,
                postal_codes: parsePostalCodesInput(raw),
              });
            }}
          />
          {(value.postal_codes ?? []).length > 0 && (
            <div className="flex flex-wrap gap-xs">
              {(value.postal_codes ?? []).slice(0, 20).map((code) => (
                <span
                  key={code}
                  className="inline-flex items-center gap-xs rounded-full border border-border-secondary bg-bg-secondary px-sm py-xxs text-xs font-medium text-text-primary"
                >
                  <span>{code}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${code}`}
                    onClick={() => {
                      const next = (value.postal_codes ?? []).filter(
                        (c) => c !== code,
                      );
                      setPincodeDraft(next.join(", "));
                      onChange({ ...value, postal_codes: next });
                    }}
                    className="text-text-tertiary hover:text-text-primary"
                  >
                    <XClose size={12} />
                  </button>
                </span>
              ))}
              {(value.postal_codes ?? []).length > 20 && (
                <span className="self-center text-xs text-text-tertiary">
                  +{(value.postal_codes ?? []).length - 20} more
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {value.area_type === "all" && (
        <p className="rounded-md border border-border-secondary bg-bg-secondary px-md py-sm text-xs text-text-secondary">
          This zone covers all valid pincodes and delivery addresses nationwide.
        </p>
      )}
    </div>
  );
}

type NativeZoneListEditorProps = {
  deliveryAreas: LocationDeliveryArea[];
  defaultCenter?: { lat: number; lng: number } | null;
  defaultName?: string;
  defaultType: DeliveryAreaType;
  allowedTypes: DeliveryAreaType[];
  onChange: (next: LocationDeliveryArea[]) => void;
};

function NativeZoneListEditor({
  deliveryAreas,
  defaultCenter,
  defaultName = "",
  defaultType,
  allowedTypes,
  onChange,
}: NativeZoneListEditorProps) {
  const [editingIndex, setEditingIndex] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<LocationDeliveryArea | null>(null);

  const startNew = () => {
    setDraft(createDefaultAreaForMode(defaultType, defaultName, defaultCenter));
    setEditingIndex("new");
  };

  const startEdit = (index: number) => {
    setDraft({ ...deliveryAreas[index] });
    setEditingIndex(index);
  };

  const saveDraft = () => {
    if (!draft || !isDeliveryAreaValid(draft)) return;
    if (editingIndex === "new") {
      onChange([...deliveryAreas, draft]);
    } else if (typeof editingIndex === "number") {
      const next = [...deliveryAreas];
      next[editingIndex] = draft;
      onChange(next);
    }
    setEditingIndex(null);
    setDraft(null);
  };

  const removeAt = (index: number) => {
    onChange(deliveryAreas.filter((_, i) => i !== index));
    if (editingIndex === index) {
      setEditingIndex(null);
      setDraft(null);
    }
  };

  return (
    <div className="flex flex-col gap-sm">
      <div className="flex items-center justify-between gap-sm">
        <div className="flex items-center gap-xxs text-sm font-medium text-text-secondary">
          <span>Delivery areas</span>
          <span className="text-text-brand" aria-hidden="true">
            *
          </span>
        </div>
        {editingIndex === null && (
          <Button
            hierarchy="secondary"
            size="sm"
            iconLeading={<Plus size={14} />}
            onPress={startNew}
          >
            Add zone
          </Button>
        )}
      </div>

      {deliveryAreas.length > 0 && (
        <div className="flex flex-col divide-y divide-border-secondary rounded-md border border-border-secondary bg-bg-primary">
          {deliveryAreas.map((area, idx) => (
            <div
              key={area.id ?? `zone_${idx}_${area.area_name}`}
              className="flex items-center justify-between gap-md px-md py-sm"
            >
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium text-text-primary">
                  {area.area_name}
                </span>
                <span className="text-xs text-text-tertiary">
                  {formatDeliveryAreaCoverage(area)}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-xs">
                <Button
                  hierarchy="ghost"
                  size="sm"
                  iconOnly
                  iconLeading={<Edit01 size={14} />}
                  aria-label={`Edit ${area.area_name}`}
                  onPress={() => startEdit(idx)}
                />
                <Button
                  hierarchy="ghost"
                  size="sm"
                  iconOnly
                  iconLeading={<Trash01 size={14} />}
                  aria-label={`Delete ${area.area_name}`}
                  onPress={() => removeAt(idx)}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {deliveryAreas.length === 0 && editingIndex === null && (
        <div className="flex items-center justify-between rounded-md border border-dashed border-border-secondary bg-bg-secondary/60 px-md py-sm">
          <span className="text-xs text-text-tertiary">
            Add at least one delivery zone (radius, polygon, or pincodes).
          </span>
          <Button hierarchy="secondary" size="sm" onPress={startNew}>
            Configure zone
          </Button>
        </div>
      )}

      {editingIndex !== null && draft && (
        <div className="flex flex-col gap-md rounded-md border border-border-secondary bg-bg-secondary/40 p-md">
          <DeliveryAreaEditorFields
            value={draft}
            defaultCenter={defaultCenter}
            allowedTypes={allowedTypes}
            onChange={setDraft}
          />
          <div className="flex items-center justify-end gap-sm">
            <Button
              hierarchy="secondary"
              size="sm"
              onPress={() => {
                setEditingIndex(null);
                setDraft(null);
              }}
            >
              Cancel
            </Button>
            <Button
              hierarchy="primary"
              size="sm"
              isDisabled={!isDeliveryAreaValid(draft)}
              onPress={saveDraft}
            >
              {editingIndex === "new" ? "Add zone" : "Update zone"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export type LocationFulfillmentFieldsProps = {
  commerceType: CommerceType;
  fulfillmentMethods: string[];
  deliveryAreas: LocationDeliveryArea[];
  defaultCenter?: { lat: number; lng: number } | null;
  defaultName?: string;
  onChange: (patch: {
    commerceType?: CommerceType;
    fulfillmentMethods?: string[];
    deliveryAreas?: LocationDeliveryArea[];
  }) => void;
};

/**
 * Radio-styled expandable card that keeps its expanded body OUTSIDE any `<label>`.
 * Wrapping interactive controls or a Google Maps canvas inside an HTML `<label>`
 * (as React Aria's `Radio` / `ExpandableRadioCard` does) causes any click on a
 * non-form element like the map to activate the top radio input and jump-scroll
 * the modal back to the top of the Commerce type section.
 */
function CommerceTypeOptionCard({
  selected,
  title,
  description,
  onSelect,
  children,
}: {
  selected: boolean;
  title: string;
  description: string;
  onSelect: () => void;
  children?: ReactNode;
}) {
  return (
    <div
      className={`relative flex w-full flex-col rounded-xl p-xl transition-all duration-100 ${
        selected
          ? "border-2 border-brand-600 bg-brand-25"
          : "border border-secondary bg-bg-primary hover:bg-bg-secondary"
      }`}
    >
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={onSelect}
        className="flex w-full cursor-pointer items-start gap-md rounded-md text-left outline-none focus-visible:shadow-focus-brand"
      >
        <span
          className={`relative mt-[2px] flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-full transition-all duration-100 ${
            selected
              ? "border-2 border-brand-600 bg-brand-600"
              : "border border-border-primary bg-transparent"
          }`}
        >
          {selected && (
            <span className="h-[6px] w-[6px] rounded-full bg-text-white" />
          )}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold leading-5 text-text-primary">
            {title}
          </span>
          <span className="text-sm font-normal leading-5 text-text-tertiary">
            {description}
          </span>
        </span>
      </button>

      {selected && children && (
        <div className="relative mt-lg flex flex-col gap-lg pl-2xl">
          {children}
        </div>
      )}
    </div>
  );
}

export function LocationFulfillmentFields({
  commerceType,
  fulfillmentMethods,
  deliveryAreas,
  defaultCenter,
  defaultName,
  onChange,
}: LocationFulfillmentFieldsProps) {
  const localMethods =
    commerceType === "local-delivery" ? fulfillmentMethods : [];
  const ecomMethods =
    commerceType === "ecommerce-shipping" ? fulfillmentMethods : [];

  const selectCommerceType = (nextType: CommerceType) => {
    if (nextType === commerceType) return;
    onChange({
      commerceType: nextType,
      fulfillmentMethods: [],
      deliveryAreas: [],
    });
  };

  return (
    <div className="flex flex-col gap-sm">
      <div className="flex items-center gap-xxs text-sm font-medium text-text-secondary">
        <span>Commerce type</span>
        <span className="text-text-brand" aria-hidden="true">
          *
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label="Commerce type"
        className="flex w-full flex-col gap-md"
      >
        <CommerceTypeOptionCard
          selected={commerceType === "local-delivery"}
          title="Local delivery"
          description="Best for restaurants, grocery, pharmacy, and hyperlocal businesses that fulfill within a city or area."
          onSelect={() => selectCommerceType("local-delivery")}
        >
          <ExpandableRadioCardSection label="Choose how you fulfill" isRequired>
            <CheckboxCardGroup
              aria-label="Choose how you fulfill"
              value={localMethods}
              onChange={(value) => {
                const next = value as string[];
                const addedDelivery =
                  !localMethods.includes("delivery") &&
                  next.includes("delivery");
                const removedDelivery =
                  localMethods.includes("delivery") &&
                  !next.includes("delivery");

                onChange({
                  fulfillmentMethods: next,
                  ...(removedDelivery
                    ? { deliveryAreas: [] }
                    : addedDelivery && deliveryAreas.length === 0
                      ? {
                          deliveryAreas: [
                            createDefaultAreaForMode(
                              "radius",
                              defaultName ?? "",
                              defaultCenter,
                            ),
                          ],
                        }
                      : {}),
                });
              }}
            >
              <CheckboxCard
                value="delivery"
                title="Delivery"
                description="Your delivery partners drop orders at the customer."
              />
              <CheckboxCard
                value="pickup"
                title="Pick-up"
                description="Customers collect orders directly from your outlet."
              />
            </CheckboxCardGroup>

            {localMethods.includes("delivery") && (
              <NativeZoneListEditor
                deliveryAreas={deliveryAreas}
                defaultCenter={defaultCenter}
                defaultName={defaultName}
                defaultType="radius"
                allowedTypes={["radius", "polygon", "pincodes"]}
                onChange={(next) => onChange({ deliveryAreas: next })}
              />
            )}
          </ExpandableRadioCardSection>
        </CommerceTypeOptionCard>

        <CommerceTypeOptionCard
          selected={commerceType === "ecommerce-shipping"}
          title="Ecommerce shipping"
          description="Best for fashion, electronics, beauty, and other sellers shipping pan-India or internationally."
          onSelect={() => selectCommerceType("ecommerce-shipping")}
        >
          <ExpandableRadioCardSection label="Choose how you fulfill" isRequired>
            <CheckboxCardGroup
              aria-label="Choose how you fulfill (ecommerce)"
              value={ecomMethods}
              onChange={(value) => {
                const next = value as string[];
                const addedShipping =
                  !ecomMethods.includes("shipping") &&
                  next.includes("shipping");
                const removedShipping =
                  ecomMethods.includes("shipping") &&
                  !next.includes("shipping");

                onChange({
                  fulfillmentMethods: next,
                  ...(removedShipping
                    ? { deliveryAreas: [] }
                    : addedShipping && deliveryAreas.length === 0
                      ? {
                          deliveryAreas: [
                            createDefaultAreaForMode(
                              "all",
                              defaultName ?? "",
                              defaultCenter,
                            ),
                          ],
                        }
                      : {}),
                });
              }}
            >
              <CheckboxCard
                value="shipping"
                title="Shipping"
                description="Orders shipped via integrated couriers."
              />
              <CheckboxCard
                value="pickup"
                title="Pickup"
                description="Customers collect from your fulfillment center."
              />
            </CheckboxCardGroup>

            {ecomMethods.includes("shipping") && (
              <NativeZoneListEditor
                deliveryAreas={deliveryAreas}
                defaultCenter={defaultCenter}
                defaultName={defaultName}
                defaultType="pincodes"
                allowedTypes={["pincodes", "all", "radius", "polygon"]}
                onChange={(next) => onChange({ deliveryAreas: next })}
              />
            )}
          </ExpandableRadioCardSection>
        </CommerceTypeOptionCard>
      </div>
    </div>
  );
}
