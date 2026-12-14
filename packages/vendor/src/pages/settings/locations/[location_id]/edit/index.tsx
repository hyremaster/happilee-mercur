import { Heading, toast } from "@medusajs/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate, useParams } from "react-router-dom"

import { RouteDrawer } from "@components/modals"
import { useMe } from "@hooks/api/members"
import {
  stockLocationsQueryKeys,
  useStockLocation,
} from "@hooks/api/stock-locations"
import { storeOnboardingLocationsQueryKeys } from "@hooks/api/store-onboarding-locations"
import { queryClient } from "@lib/query-client"
import { getApiErrorMessage } from "@pages/onboard/_components/api-error"
import { LocationModal } from "@pages/onboard/_components/modals/location-modal"
import {
  mapApiLocationToCentre,
  mapFulfillmentCentreToLocationPayload,
} from "@pages/onboard/_components/onboarding-mappers"
import type { FulfillmentCentre } from "@pages/onboard/_components/types"
import {
  getStoreLocations,
  updateStoreLocation,
} from "@/services/storeServices"

import { EditLocationForm } from "./_components/edit-location-form"

const LocationEdit = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { location_id } = useParams()
  const { seller_member, isPending: isMePending } = useMe()
  const sellerId = seller_member?.seller?.id

  const {
    data: onboardingData,
    isPending: isOnboardingPending,
    isError: isOnboardingError,
  } = useQuery({
    queryKey: ["store-onboarding-locations", sellerId ?? ""],
    enabled: !!sellerId,
    queryFn: () => getStoreLocations(sellerId!),
  })

  const centre = useMemo(() => {
    const match = (onboardingData?.locations ?? []).find(
      (loc) => loc.id === location_id,
    )
    return match ? mapApiLocationToCentre(match) : null
  }, [onboardingData, location_id])

  const shouldFallbackToDrawer =
    !sellerId || isOnboardingError || (!isOnboardingPending && !centre)

  const {
    stock_location,
    isPending: isStockPending,
    isError,
    error,
  } = useStockLocation(
    location_id!,
    { fields: "*address" },
    { enabled: shouldFallbackToDrawer },
  )

  const updateMutation = useMutation({
    mutationFn: (updated: FulfillmentCentre) =>
      updateStoreLocation(
        sellerId!,
        location_id!,
        mapFulfillmentCentreToLocationPayload(updated),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: stockLocationsQueryKeys.lists(),
      })
      if (location_id) {
        queryClient.invalidateQueries({
          queryKey: stockLocationsQueryKeys.detail(location_id),
        })
      }
      queryClient.invalidateQueries({
        queryKey: storeOnboardingLocationsQueryKeys.lists(),
      })
      if (sellerId) {
        queryClient.invalidateQueries({
          queryKey: ["store-delivery-areas", sellerId],
        })
        queryClient.invalidateQueries({
          queryKey: ["store-onboarding-locations", sellerId],
        })
      }
      toast.success("Location updated")
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, "Failed to update location"))
    },
  })

  if (isMePending) {
    return null
  }

  if (sellerId && !isOnboardingError) {
    if (isOnboardingPending) {
      return null
    }

    if (centre) {
      return (
        <LocationModal
          key={centre.id}
          isOpen
          mode="edit"
          centre={centre}
          isSaving={updateMutation.isPending}
          onOpenChange={(open) => {
            if (!open) {
              navigate(`/settings/locations/${location_id}`, { replace: true })
            }
          }}
          onSave={async (updated) => {
            await updateMutation.mutateAsync(updated)
          }}
        />
      )
    }
  }

  const ready = !isStockPending && !!stock_location

  if (isError) {
    throw error
  }

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <Heading className="capitalize">{t("locations.editLocation")}</Heading>
      </RouteDrawer.Header>
      {ready && <EditLocationForm location={stock_location} />}
    </RouteDrawer>
  )
}

export const Component = LocationEdit
