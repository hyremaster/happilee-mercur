import { Button, Container, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { Children, ReactNode, useMemo, useState } from "react";
import { useLoaderData } from "react-router-dom";

import { StoreFeatureKey } from "@mercurjs/types";

import { SingleColumnPage } from "@components/layout/pages";
import { useMe } from "@hooks/api/members";
import { useStockLocations } from "@hooks/api/stock-locations";
import { useStoreFeatures } from "@hooks/api/store-features";
import {
  getStoreLocations,
  type StoreLocationRow,
} from "@/services/storeServices";

import { DeliveryAreasSection } from "./_components/delivery-areas-section";
import { DeliveryChargesSection } from "./_components/delivery-charges-section";
import { DeliveryRequestsSection } from "./_components/delivery-requests-section";
import LocationListItem from "./_components/location-list-item";
import { LocationListHeader } from "./_components/location-list-header";
import { LOCATION_LIST_FIELDS } from "./constants";
import { shippingListLoader } from "./loader";

const Root = ({ children }: { children?: ReactNode }) => {
  const { isEnabled } = useStoreFeatures();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;
  const [searchQuery, setSearchQuery] = useState("");

  const initialData = useLoaderData() as Awaited<
    ReturnType<typeof shippingListLoader>
  >;

  const {
    stock_locations: stockLocations = [],
    isError,
    error,
  } = useStockLocations(
    {
      fields: LOCATION_LIST_FIELDS,
    },
    // @ts-expect-error
    { initialData },
  );

  const { data: onboardingLocationsData } = useQuery({
    queryKey: ["store-onboarding-locations", sellerId ?? ""],
    enabled: !!sellerId,
    queryFn: () => getStoreLocations(sellerId!),
  });

  const detailById = useMemo(() => {
    const map = new Map<string, StoreLocationRow>();
    for (const row of onboardingLocationsData?.locations ?? []) {
      map.set(row.id, row);
    }
    return map;
  }, [onboardingLocationsData]);

  const filteredLocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stockLocations;
    return stockLocations.filter((loc) => {
      const detail = detailById.get(loc.id);
      const haystack = [
        loc.name,
        loc.address?.address_1,
        loc.address?.city,
        loc.address?.province,
        loc.address?.postal_code,
        ...(detail?.delivery_areas ?? []).map((a) => a.area_name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [stockLocations, detailById, searchQuery]);

  if (isError) {
    throw error;
  }

  return (
    <>
      {Children.count(children) > 0 ? (
        children
      ) : (
        <SingleColumnPage hasOutlet>
          <LocationListHeader
            totalCount={stockLocations.length}
            filteredCount={filteredLocations.length}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
          />
          <div className="flex flex-col gap-3">
            {filteredLocations.map((location) => (
              <LocationListItem
                key={location.id}
                location={location}
                detail={detailById.get(location.id)}
                sellerId={sellerId}
              />
            ))}
            {stockLocations.length > 0 && filteredLocations.length === 0 && (
              <Container className="flex items-center justify-between px-6 py-6">
                <Text size="small" className="text-ui-fg-subtle">
                  No locations matching &ldquo;{searchQuery.trim()}&rdquo;.
                </Text>
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => setSearchQuery("")}
                >
                  Clear search
                </Button>
              </Container>
            )}
          </div>
          <DeliveryAreasSection
            branches={stockLocations.map((location) => ({
              id: location.id,
              name: location.name,
            }))}
          />
          <DeliveryRequestsSection />
          {isEnabled(StoreFeatureKey.DELIVERY_CHARGE_RULES) && (
            <DeliveryChargesSection />
          )}
        </SingleColumnPage>
      )}
    </>
  );
};

export const LocationListPage = Object.assign(Root, {
  Header: LocationListHeader,
  ListItem: LocationListItem,
});
