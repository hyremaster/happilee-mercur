import { zodResolver } from "@hookform/resolvers/zod"
import { Button, Heading, Input, Text, toast } from "@medusajs/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as zod from "zod"
import { Form } from "@components/common/form"
import { CountrySelect } from "@components/inputs/country-select"
import {
  RouteFocusModal,
  useRouteModal,
} from "@components/modals"
import { KeyboundForm } from "@components/utilities/keybound-form"
import { useMe } from "@hooks/api/members"
import {
  stockLocationsQueryKeys,
  useCreateStockLocation,
} from "@hooks/api/stock-locations"
import { queryClient } from "@lib/query-client"
import {
  isLocationFulfillmentValid,
  LocationFulfillmentFields,
} from "@pages/onboard/_components/shared/location-fulfillment-fields"
import type {
  CommerceType,
  LocationDeliveryArea,
} from "@pages/onboard/_components/types"
import {
  createStoreLocation,
  getStoreLocations,
} from "@/services/storeServices"

const toApiCommerceType = (commerceType: CommerceType): string | null => {
  if (commerceType === "local-delivery") return "local_delivery"
  if (commerceType === "ecommerce-shipping") return "ecommerce_shipping"
  return null
}

const CreateLocationSchema = zod.object({
  name: zod.string().min(1),
  address: zod.object({
    address_1: zod.string().min(1),
    address_2: zod.string().optional(),
    country_code: zod.string().min(2).max(2),
    city: zod.string().optional(),
    postal_code: zod.string().optional(),
    province: zod.string().optional(),
    company: zod.string().optional(),
    phone: zod.string().optional(),
  }),
})

export const CreateLocationForm = () => {
  const { t } = useTranslation()
  const { handleSuccess } = useRouteModal()
  const { seller_member } = useMe()
  const sellerId = seller_member?.seller?.id

  const [commerceType, setCommerceType] = useState<CommerceType>("")
  const [fulfillmentMethods, setFulfillmentMethods] = useState<string[]>([])
  const [deliveryAreas, setDeliveryAreas] = useState<LocationDeliveryArea[]>([])

  const { data: existingLocationsData } = useQuery({
    queryKey: ["store-onboarding-locations", sellerId ?? ""],
    enabled: !!sellerId,
    queryFn: () => getStoreLocations(sellerId!),
  })

  const assignedElsewhere = useMemo(() => {
    const map: Record<string, string> = {}
    for (const loc of existingLocationsData?.locations ?? []) {
      for (const a of loc.delivery_areas ?? []) {
        map[a.area_sense_id] = loc.name ?? "another branch"
      }
    }
    return map
  }, [existingLocationsData])

  const form = useForm<zod.infer<typeof CreateLocationSchema>>({
    defaultValues: {
      name: "",
      address: {
        address_1: "",
        address_2: "",
        city: "",
        company: "",
        country_code: "",
        phone: "",
        postal_code: "",
        province: "",
      },
    },
    resolver: zodResolver(CreateLocationSchema),
  })

  const { mutateAsync: createPlainLocation, isPending: isCreatingPlain } =
    useCreateStockLocation()

  const { mutateAsync: createOnboardingLocation, isPending: isCreatingFull } =
    useMutation({
      mutationFn: (values: zod.infer<typeof CreateLocationSchema>) =>
        createStoreLocation(sellerId!, {
          name: values.name,
          address: {
            address_1: values.address.address_1,
            city: values.address.city || null,
            country_code: values.address.country_code,
            province: values.address.province || null,
            postal_code: values.address.postal_code || null,
            phone: values.address.phone || null,
          },
          commerce_type: toApiCommerceType(commerceType),
          fulfillment_methods: fulfillmentMethods,
          delivery_areas: deliveryAreas,
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: stockLocationsQueryKeys.lists(),
        })
        if (sellerId) {
          queryClient.invalidateQueries({
            queryKey: ["store-delivery-areas", sellerId],
          })
          queryClient.invalidateQueries({
            queryKey: ["store-onboarding-locations", sellerId],
          })
        }
      },
    })

  const isPending = isCreatingPlain || isCreatingFull
  const isFulfillmentReady =
    !sellerId ||
    isLocationFulfillmentValid({
      commerceType,
      fulfillmentMethods,
      deliveryAreas,
    })

  const handleSubmit = form.handleSubmit(async (values) => {
    if (sellerId) {
      if (!isFulfillmentReady) {
        toast.error(
          "Please select a commerce type, fulfillment method, and delivery area.",
        )
        return
      }
      try {
        const { location } = await createOnboardingLocation(values)
        toast.success(t("locations.toast.create"))
        handleSuccess(`/settings/locations/${location.id}`)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to create location")
      }
      return
    }

    await createPlainLocation(
      {
        name: values.name,
        address: values.address,
      },
      {
        onSuccess: ({ stock_location }) => {
          toast.success(t("locations.toast.create"))

          handleSuccess(`/settings/locations/${stock_location.id}`)
        },
        onError: (e) => {
          toast.error(e.message)
        },
      }
    )
  })

  return (
    <RouteFocusModal.Form form={form}>
      <KeyboundForm
        onSubmit={handleSubmit}
        className="flex h-full flex-col overflow-hidden"
      >
        <RouteFocusModal.Header />
        <RouteFocusModal.Body className="flex flex-1 flex-col overflow-hidden">
          <div className="flex flex-1 flex-col items-center overflow-y-auto">
            <div className="flex w-full max-w-[720px] flex-col gap-y-8 px-2 py-16">
              <div>
                <Heading className="capitalize">
                  {t("stockLocations.create.header")}
                </Heading>
                <Text size="small" className="text-ui-fg-subtle">
                  {t("stockLocations.create.hint")}
                </Text>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Form.Field
                  control={form.control}
                  name="name"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label>{t("fields.name")}</Form.Label>
                        <Form.Control>
                          <Input size="small" {...field} />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Form.Field
                  control={form.control}
                  name="address.address_1"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label>{t("fields.address")}</Form.Label>
                        <Form.Control>
                          <Input size="small" {...field} />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
                <Form.Field
                  control={form.control}
                  name="address.address_2"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label optional>{t("fields.address2")}</Form.Label>
                        <Form.Control>
                          <Input size="small" {...field} />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
                <Form.Field
                  control={form.control}
                  name="address.postal_code"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label optional>
                          {t("fields.postalCode")}
                        </Form.Label>
                        <Form.Control>
                          <Input size="small" {...field} />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
                <Form.Field
                  control={form.control}
                  name="address.city"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label optional>{t("fields.city")}</Form.Label>
                        <Form.Control>
                          <Input size="small" {...field} />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
                <Form.Field
                  control={form.control}
                  name="address.country_code"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label>{t("fields.country")}</Form.Label>
                        <Form.Control>
                          <CountrySelect {...field} />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
                <Form.Field
                  control={form.control}
                  name="address.province"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label optional>{t("fields.state")}</Form.Label>
                        <Form.Control>
                          <Input size="small" {...field} />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
                <Form.Field
                  control={form.control}
                  name="address.company"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label optional>{t("fields.company")}</Form.Label>
                        <Form.Control>
                          <Input size="small" {...field} />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
                <Form.Field
                  control={form.control}
                  name="address.phone"
                  render={({ field }) => {
                    return (
                      <Form.Item>
                        <Form.Label optional>{t("fields.phone")}</Form.Label>
                        <Form.Control>
                          <Input size="small" {...field} />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
              </div>
              {sellerId && (
                <LocationFulfillmentFields
                  commerceType={commerceType}
                  fulfillmentMethods={fulfillmentMethods}
                  deliveryAreas={deliveryAreas}
                  assignedElsewhere={assignedElsewhere}
                  onChange={(patch) => {
                    if (patch.commerceType !== undefined) {
                      setCommerceType(patch.commerceType)
                    }
                    if (patch.fulfillmentMethods !== undefined) {
                      setFulfillmentMethods(patch.fulfillmentMethods)
                    }
                    if (patch.deliveryAreas !== undefined) {
                      setDeliveryAreas(patch.deliveryAreas)
                    }
                  }}
                />
              )}
            </div>
          </div>
        </RouteFocusModal.Body>
        <RouteFocusModal.Footer>
          <div className="flex items-center justify-end gap-x-2">
            <RouteFocusModal.Close asChild>
              <Button size="small" variant="secondary">
                {t("actions.cancel")}
              </Button>
            </RouteFocusModal.Close>
            <Button
              type="submit"
              size="small"
              isLoading={isPending}
              disabled={!isFulfillmentReady}
            >
              {t("actions.save")}
            </Button>
          </div>
        </RouteFocusModal.Footer>
      </KeyboundForm>
    </RouteFocusModal.Form>
  )
}
