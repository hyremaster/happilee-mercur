import { Children, ReactNode } from "react";
import { useLoaderData, useParams } from "react-router-dom";

import { StoreFeatureKey } from "@mercurjs/types";

import { SingleColumnPageSkeleton } from "@components/common/skeleton";
import { SingleColumnPage } from "@components/layout/pages";
import { useStockLocation } from "@hooks/api/stock-locations";
import { useStoreFeatures } from "@hooks/api/store-features";

import { LocationCommerceSection } from "./_components/location-commerce-section";
import { LocationGeneralSection } from "./_components/location-general-section";
import { LocationDeliverySlotsSection } from "./_components/location-delivery-slots-section";
import { LOCATION_DETAILS_FIELD } from "./constants";

import type { locationLoader } from "./loader";

const Root = ({ children }: { children?: ReactNode }) => {
  const { isEnabled } = useStoreFeatures();
  const initialData = useLoaderData() as Awaited<
    ReturnType<typeof locationLoader>
  >;

  const { location_id } = useParams();
  const {
    stock_location: location,
    isPending: isLoading,
    isError,
    error,
  } = useStockLocation(
    location_id!,
    { fields: LOCATION_DETAILS_FIELD },
    { initialData },
  );

  if (isLoading || !location) {
    return <SingleColumnPageSkeleton sections={3} />;
  }

  if (isError) {
    throw error;
  }

  return (
    <>
      {Children.count(children) > 0 ? (
        children
      ) : (
        <SingleColumnPage data={location} hasOutlet>
          <LocationGeneralSection location={location} />
          <LocationCommerceSection locationId={location.id} />
          {isEnabled(StoreFeatureKey.DELIVERY_SLOTS) && (
            <LocationDeliverySlotsSection locationId={location.id} />
          )}
        </SingleColumnPage>
      )}
    </>
  );
};

export const LocationDetailPage = Object.assign(Root, {
  MainGeneralSection: LocationGeneralSection,
});
