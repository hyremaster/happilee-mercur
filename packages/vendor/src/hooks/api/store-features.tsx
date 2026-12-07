import {
  ResolvedStoreFeaturesResponse,
  StoreFeatureKey,
} from "@mercurjs/types";
import { useQuery } from "@tanstack/react-query";

import { fetchQuery } from "@lib/client";
import { queryKeysFactory } from "@lib/query-key-factory";

export const storeFeaturesQueryKeys = queryKeysFactory("store-features");

export const useStoreFeatures = () => {
  const { data, ...rest } = useQuery<ResolvedStoreFeaturesResponse>({
    queryKey: storeFeaturesQueryKeys.detail("me"),
    queryFn: () =>
      fetchQuery("/vendor/stores/features", {
        method: "GET",
      }),
    staleTime: 60_000,
  });

  const isEnabled = (key: StoreFeatureKey): boolean =>
    Boolean(data?.features?.[key]);

  return {
    ...data,
    isEnabled,
    ...rest,
  };
};
