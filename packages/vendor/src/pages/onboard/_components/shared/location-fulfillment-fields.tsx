import { RefreshCw01, SearchLg, XClose } from "@happilee-app/icons";
import {
  Button,
  CheckboxCard,
  CheckboxCardGroup,
  ExpandableRadioCard,
  ExpandableRadioCardSection,
  InputField,
  RadioGroup,
} from "@happilee-app/ui";
import { useMemo, useState } from "react";

import { getAreaSenseAppUrl } from "@/lib/environment";
import type { AreaSenseArea } from "@/services/onboardingServices";

import { filterAreaSenseAreasByType } from "../area-sense-area-type";
import { isLocationFulfillmentValid } from "../commerce-type";
import type { CommerceType, LocationDeliveryArea } from "../types";
import { useAreaSenseAreas } from "../use-area-sense-areas";

export { isLocationFulfillmentValid };

type MultiAreaPickerProps = {
  areas: AreaSenseArea[];
  selectedAreas: LocationDeliveryArea[];
  assignedElsewhere?: Record<string, string>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onChange: (next: LocationDeliveryArea[]) => void;
};

function MultiAreaPicker({
  areas,
  selectedAreas,
  assignedElsewhere = {},
  isLoading,
  isError,
  onRetry,
  onChange,
}: MultiAreaPickerProps) {
  const [search, setSearch] = useState("");

  const selectedIds = useMemo(
    () => new Set(selectedAreas.map((a) => a.area_sense_id)),
    [selectedAreas],
  );

  // Keep any already-selected area visible even if it was renamed/removed in Area Sense.
  const combinedOptions = useMemo(() => {
    const byId = new Map<string, { area_sense_id: string; area_name: string }>();
    for (const a of areas) {
      byId.set(a.area_sense_id, {
        area_sense_id: a.area_sense_id,
        area_name: a.area_name,
      });
    }
    for (const sel of selectedAreas) {
      if (!byId.has(sel.area_sense_id)) {
        byId.set(sel.area_sense_id, sel);
      }
    }
    return [...byId.values()];
  }, [areas, selectedAreas]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return combinedOptions;
    return combinedOptions.filter((a) => a.area_name.toLowerCase().includes(q));
  }, [combinedOptions, search]);

  if (isError) {
    return (
      <div className="flex flex-col gap-sm rounded-md border border-border-secondary bg-bg-secondary px-lg py-md">
        <p className="text-sm text-text-secondary">
          We couldn&apos;t load delivery areas right now.
        </p>
        <Button
          hierarchy="secondary"
          size="sm"
          iconLeading={<RefreshCw01 />}
          onPress={onRetry}
        >
          Try again
        </Button>
      </div>
    );
  }

  const toggleArea = (option: LocationDeliveryArea) => {
    if (selectedIds.has(option.area_sense_id)) {
      onChange(
        selectedAreas.filter((a) => a.area_sense_id !== option.area_sense_id),
      );
    } else {
      onChange([...selectedAreas, option]);
    }
  };

  return (
    <div className="flex flex-col gap-sm">
      {selectedAreas.length > 0 && (
        <div className="flex flex-wrap gap-xs">
          {selectedAreas.map((area) => (
            <span
              key={area.area_sense_id}
              className="inline-flex items-center gap-xs rounded-full border border-border-secondary bg-bg-secondary px-md py-xxs text-xs font-medium text-text-primary"
            >
              <span>{area.area_name}</span>
              <button
                type="button"
                aria-label={`Remove ${area.area_name}`}
                onClick={() => toggleArea(area)}
                className="text-text-tertiary hover:text-text-primary"
              >
                <XClose size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      {combinedOptions.length > 5 && (
        <InputField
          aria-label="Search delivery areas"
          placeholder="Search saved locations..."
          iconLeading={<SearchLg />}
          size="sm"
          value={search}
          onChange={setSearch}
        />
      )}

      <div className="max-h-48 overflow-y-auto rounded-md border border-border-secondary bg-bg-primary divide-y divide-border-secondary">
        {isLoading ? (
          <p className="px-md py-md text-sm text-text-tertiary">
            Loading areas...
          </p>
        ) : filtered.length === 0 ? (
          <p className="px-md py-md text-sm text-text-tertiary">
            {combinedOptions.length === 0
              ? "No matching areas found in Area Sense."
              : "No areas match your search."}
          </p>
        ) : (
          filtered.map((option) => {
            const checked = selectedIds.has(option.area_sense_id);
            const assignedBranch = assignedElsewhere[option.area_sense_id];
            const disabled = !checked && !!assignedBranch;

            return (
              <label
                key={option.area_sense_id}
                className={`flex items-center justify-between gap-md px-md py-sm text-sm ${
                  disabled
                    ? "cursor-not-allowed bg-bg-secondary/50 text-text-tertiary"
                    : "cursor-pointer hover:bg-bg-secondary/60 text-text-primary"
                }`}
              >
                <span className="flex items-center gap-sm min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggleArea(option)}
                    className="h-4 w-4 rounded border-border-primary accent-[var(--colors-brand-600)]"
                  />
                  <span className="truncate">{option.area_name}</span>
                </span>
                {disabled && (
                  <span className="shrink-0 text-xs text-text-tertiary">
                    Assigned to {assignedBranch}
                  </span>
                )}
              </label>
            );
          })
        )}
      </div>
    </div>
  );
}

export type LocationFulfillmentFieldsProps = {
  commerceType: CommerceType;
  fulfillmentMethods: string[];
  deliveryAreas: LocationDeliveryArea[];
  /** Map of `area_sense_id -> branchName` for areas owned by OTHER locations. */
  assignedElsewhere?: Record<string, string>;
  onChange: (patch: {
    commerceType?: CommerceType;
    fulfillmentMethods?: string[];
    deliveryAreas?: LocationDeliveryArea[];
  }) => void;
};

export function LocationFulfillmentFields({
  commerceType,
  fulfillmentMethods,
  deliveryAreas,
  assignedElsewhere,
  onChange,
}: LocationFulfillmentFieldsProps) {
  const areaSenseAppUrl = getAreaSenseAppUrl();
  const {
    areas,
    isLoading: isLoadingAreas,
    isError: isAreasError,
    refetch: refetchAreas,
  } = useAreaSenseAreas();

  const geoAreas = filterAreaSenseAreasByType(areas, "geo_locations");
  const zipAreas = filterAreaSenseAreasByType(areas, "zip_codes");

  const localMethods =
    commerceType === "local-delivery" ? fulfillmentMethods : [];
  const ecomMethods =
    commerceType === "ecommerce-shipping" ? fulfillmentMethods : [];

  return (
    <div className="flex flex-col gap-sm">
      <div className="flex items-center gap-xxs text-sm font-medium text-text-secondary">
        <span>Commerce type</span>
        <span className="text-text-brand" aria-hidden="true">
          *
        </span>
      </div>

      <RadioGroup
        aria-label="Commerce type"
        value={commerceType}
        onChange={(value) => {
          if (value === commerceType) return;
          onChange({
            commerceType: value as CommerceType,
            fulfillmentMethods: [],
            deliveryAreas: [],
          });
        }}
        itemsClassName="gap-md w-full"
      >
        <ExpandableRadioCard
          value="local-delivery"
          title="Local delivery"
          description="Best for restaurants, grocery, pharmacy, and hyperlocal businesses that fulfill within a city or area."
        >
          <ExpandableRadioCardSection label="Choose how you fulfill" isRequired>
            <CheckboxCardGroup
              aria-label="Choose how you fulfill"
              value={localMethods}
              onChange={(value) => {
                const next = value as string[];
                const clearsArea =
                  localMethods.includes("delivery") &&
                  !next.includes("delivery");
                onChange({
                  fulfillmentMethods: next,
                  ...(clearsArea ? { deliveryAreas: [] } : {}),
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
              <div className="flex flex-col gap-xs">
                <div className="flex items-center gap-xxs text-sm font-medium text-text-secondary">
                  <span>Delivery available areas (from your </span>
                  <a
                    href={areaSenseAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-text-brand underline"
                  >
                    Area Sense
                  </a>
                  <span> module)</span>
                  <span className="text-text-brand" aria-hidden="true">
                    *
                  </span>
                </div>
                <MultiAreaPicker
                  areas={geoAreas}
                  selectedAreas={deliveryAreas}
                  assignedElsewhere={assignedElsewhere}
                  isLoading={isLoadingAreas}
                  isError={isAreasError}
                  onRetry={() => {
                    void refetchAreas();
                  }}
                  onChange={(next) => onChange({ deliveryAreas: next })}
                />
              </div>
            )}
          </ExpandableRadioCardSection>
        </ExpandableRadioCard>

        <ExpandableRadioCard
          value="ecommerce-shipping"
          title="Ecommerce shipping"
          description="Best for fashion, electronics, beauty, and other sellers shipping pan-India or internationally."
        >
          <ExpandableRadioCardSection label="Choose how you fulfill" isRequired>
            <CheckboxCardGroup
              aria-label="Choose how you fulfill (ecommerce)"
              value={ecomMethods}
              onChange={(value) => {
                const next = value as string[];
                const clearsArea =
                  ecomMethods.includes("shipping") &&
                  !next.includes("shipping");
                onChange({
                  fulfillmentMethods: next,
                  ...(clearsArea ? { deliveryAreas: [] } : {}),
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
              <div className="flex flex-col gap-xs">
                <div className="flex items-center gap-xxs text-sm font-medium text-text-secondary">
                  <span>Delivery available areas (from your </span>
                  <a
                    href={areaSenseAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-text-brand underline"
                  >
                    Area Sense
                  </a>
                  <span> module)</span>
                  <span className="text-text-brand" aria-hidden="true">
                    *
                  </span>
                </div>
                <MultiAreaPicker
                  areas={zipAreas}
                  selectedAreas={deliveryAreas}
                  assignedElsewhere={assignedElsewhere}
                  isLoading={isLoadingAreas}
                  isError={isAreasError}
                  onRetry={() => {
                    void refetchAreas();
                  }}
                  onChange={(next) => onChange({ deliveryAreas: next })}
                />
              </div>
            )}
          </ExpandableRadioCardSection>
        </ExpandableRadioCard>
      </RadioGroup>
    </div>
  );
}
