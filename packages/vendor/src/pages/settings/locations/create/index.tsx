import { toast } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"
import { useNavigate } from "react-router-dom"

import { RouteFocusModal } from "@components/modals"
import { useMe } from "@hooks/api/members"
import { stockLocationsQueryKeys } from "@hooks/api/stock-locations"
import { storeOnboardingLocationsQueryKeys } from "@hooks/api/store-onboarding-locations"
import { queryClient } from "@lib/query-client"
import { getApiErrorMessage } from "@pages/onboard/_components/api-error"
import { LocationModal } from "@pages/onboard/_components/modals/location-modal"
import { mapFulfillmentCentreToLocationPayload } from "@pages/onboard/_components/onboarding-mappers"
import type { FulfillmentCentre } from "@pages/onboard/_components/types"
import { createStoreLocation } from "@/services/storeServices"

import { CreateLocationForm } from "./_components/create-location-form"

const LocationCreate = () => {
  const navigate = useNavigate()
  const { seller_member, isPending: isMePending } = useMe()
  const sellerId = seller_member?.seller?.id

  const createMutation = useMutation({
    mutationFn: (centre: FulfillmentCentre) =>
      createStoreLocation(
        sellerId!,
        mapFulfillmentCentreToLocationPayload(centre),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: stockLocationsQueryKeys.lists(),
      })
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
      toast.success("Location added")
    },
    onError: (error) => {
      toast.error(getApiErrorMessage(error, "Failed to add location"))
    },
  })

  if (isMePending) {
    return null
  }

  if (!sellerId) {
    return (
      <RouteFocusModal>
        <CreateLocationForm />
      </RouteFocusModal>
    )
  }

  return (
    <LocationModal
      isOpen
      mode="add"
      isSaving={createMutation.isPending}
      onOpenChange={(open) => {
        if (!open) {
          navigate("/settings/locations", { replace: true })
        }
      }}
      onSave={async (centre) => {
        await createMutation.mutateAsync(centre)
      }}
    />
  )
}

export const Component = LocationCreate
