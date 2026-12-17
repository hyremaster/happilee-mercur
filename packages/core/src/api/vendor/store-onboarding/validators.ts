import { z } from "zod"
import {
  createFindParams,
  createSelectParams,
} from "@medusajs/medusa/api/utils/validators"
import {
  StoreCommerceType,
  StoreDeliveryAreaType,
  StoreFulfillmentMethod,
  StoreIndustry,
  StoreOrderStatusType,
  StorePaymentGatewayType,
} from "@mercurjs/types"

export type VendorGetStoresParamsType = z.infer<typeof VendorGetStoresParams>
export const VendorGetStoresParams = createFindParams({
  offset: 0,
  limit: 50,
}).merge(
  z.object({
    q: z.string().optional(),
    search: z.string().optional(),
    industry: z.union([z.string(), z.array(z.string())]).optional(),
    commerce_type: z.union([z.string(), z.array(z.string())]).optional(),
    status: z.union([z.string(), z.array(z.string())]).optional(),
  })
)

export type VendorGetStoreParamsType = z.infer<typeof VendorGetStoreParams>
export const VendorGetStoreParams = createSelectParams()

const addressSchema = z.object({
  name: z.string().nullable().optional(),
  company: z.string().nullable().optional(),
  first_name: z.string().nullable().optional(),
  last_name: z.string().nullable().optional(),
  address_1: z.string().nullable().optional(),
  address_2: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  country_code: z.string().nullable().optional(),
  province: z.string().nullable().optional(),
  postal_code: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
})

const professionalDetailsSchema = z.object({
  corporate_name: z.string().nullable().optional(),
  registration_number: z.string().nullable().optional(),
  tax_id: z
    .string()
    .nullable()
    .optional()
    .refine(
      (value) =>
        value == null ||
        value.trim() === "" ||
        /^[A-Za-z0-9\s\-\/.]+$/.test(value.trim()),
      {
        message:
          "Tax/GST number can only include letters, numbers, spaces, hyphens, dots, and slashes.",
      }
    ),
})

// India's GSTIN is always exactly 15 alphanumeric characters (no separators).
const GSTIN_PATTERN = /^[A-Za-z0-9]{15}$/

function validateGstinForCountry(
  data: {
    address?: { country_code?: string | null } | null
    professional_details?: { tax_id?: string | null } | null
  },
  ctx: z.RefinementCtx
) {
  const taxId = data.professional_details?.tax_id?.trim()
  if (!taxId) {
    return
  }

  const countryCode = data.address?.country_code?.trim().toLowerCase()
  if (countryCode === "in" && !GSTIN_PATTERN.test(taxId)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["professional_details", "tax_id"],
      message: "GST number must be exactly 15 alphanumeric characters.",
    })
  }
}

const paymentConfigSchema = z.object({
  online_enabled: z.boolean().optional(),
  payment_provider_id: z.string().nullable().optional(),
  cod_enabled: z.boolean().optional(),
  cod_min_amount: z.number().nullable().optional(),
  cod_max_amount: z.number().nullable().optional(),
  currency_code: z.string().nullable().optional(),
})

const paymentGatewayCredentialsSchema = z.object({
  key_id: z.string(),
  key_secret: z.string(),
  webhook_secret: z.string().optional(),
})

// A single gateway entry inside the POST /:id array. `id` present => update
// that row; absent => create. `label` distinguishes multiple accounts of the
// same gateway type.
const paymentGatewaySchema = z.object({
  id: z.string().optional(),
  gateway: z.nativeEnum(StorePaymentGatewayType),
  label: z.string().min(1),
  is_active: z.boolean().optional(),
  credentials: paymentGatewayCredentialsSchema,
  metadata: z.record(z.unknown()).nullable().optional(),
})

// POST /vendor/store-onboarding/:id/payment-gateways — create one account.
export type VendorCreatePaymentGatewayType = z.infer<
  typeof VendorCreatePaymentGateway
>
export const VendorCreatePaymentGateway = z.object({
  gateway: z.nativeEnum(StorePaymentGatewayType),
  label: z.string().min(1),
  is_active: z.boolean().optional(),
  credentials: paymentGatewayCredentialsSchema,
  metadata: z.record(z.unknown()).nullable().optional(),
})

// POST /vendor/store-onboarding/:id/payment-gateways/:gateway_id — update one.
export type VendorUpdatePaymentGatewayType = z.infer<
  typeof VendorUpdatePaymentGateway
>
export const VendorUpdatePaymentGateway = z.object({
  label: z.string().min(1).optional(),
  is_active: z.boolean().optional(),
  credentials: paymentGatewayCredentialsSchema.optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
})

const orderStatusSchema = z.object({
  status: z.nativeEnum(StoreOrderStatusType),
  display_name: z.string(),
  color: z.string().nullable().optional(),
  is_active: z.boolean().optional(),
  is_required: z.boolean().optional(),
  rank: z.number().optional(),
})

// POST /vendor/store-onboarding — create a store (wizard step 1, draft).
export type VendorCreateStoreType = z.infer<typeof VendorCreateStore>
export const VendorCreateStore = z.object({
  // Seller (store) core fields — reused Mercur Seller.
  name: z.string(),
  handle: z.string().optional(),
  email: z.string().email(),
  phone: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  currency_code: z.string(),
  // For an unregistered creator (no member yet).
  member_email: z.string().email().optional(),
  first_name: z.string().nullable().optional(),
  last_name: z.string().nullable().optional(),
  // Owner @handle (member_profile).
  owner_handle: z.string().optional(),
  // Step 1 — business details.
  industry: z.nativeEnum(StoreIndustry).nullable().optional(),
  address: addressSchema.optional(),
  professional_details: professionalDetailsSchema.optional(),
  // Step 2/4 may also be sent up front (all optional, wizard fills over time).
  commerce_type: z.nativeEnum(StoreCommerceType).nullable().optional(),
  fulfillment_methods: z.array(z.nativeEnum(StoreFulfillmentMethod)).nullable().optional(),
  storefront_template: z.string().nullable().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
}).superRefine(validateGstinForCountry)

// POST /vendor/store-onboarding/:id — update store_profile extension data
// (steps 2-4). Seller-native fields (name/address/professional) use the existing
// /vendor/sellers/:id endpoints.
// ---- Onboarding drafts (save & resume) ------------------------------------

export type VendorGetDraftsParamsType = z.infer<typeof VendorGetDraftsParams>
export const VendorGetDraftsParams = createFindParams({
  offset: 0,
  limit: 50,
}).merge(
  z.object({
    status: z.union([z.string(), z.array(z.string())]).optional(),
  })
)

export type VendorGetDraftParamsType = z.infer<typeof VendorGetDraftParams>
export const VendorGetDraftParams = createSelectParams()

// POST /vendor/store-onboarding/drafts — start a draft (optionally seeded).
export type VendorCreateDraftType = z.infer<typeof VendorCreateDraft>
export const VendorCreateDraft = z.object({
  draft_data: z.record(z.unknown()).optional(),
  onboarding_step: z.number().int().min(0).max(4).optional(),
})

// POST /vendor/store-onboarding/drafts/:draft_id — save one screen.
// Loose by design: partial screen data is allowed mid-wizard.
export type VendorSaveDraftStepType = z.infer<typeof VendorSaveDraftStep>
export const VendorSaveDraftStep = z.object({
  step: z.number().int().min(1).max(4),
  data: z.record(z.unknown()),
})

// POST /vendor/store-onboarding/drafts/:draft_id/submit
export type VendorSubmitDraftType = z.infer<typeof VendorSubmitDraft>
export const VendorSubmitDraft = z.object({}).passthrough()

// ---- Fulfillment centres (wizard step 3) ----------------------------------

const storeLocationAddressSchema = z.object({
  address_1: z.string(),
  address_2: z.string().nullish(),
  company: z.string().nullish(),
  city: z.string().nullish(),
  country_code: z.string(),
  province: z.string().nullish(),
  postal_code: z.string().nullish(),
  phone: z.string().nullish(),
})

export type VendorGetStoreLocationsParamsType = z.infer<
  typeof VendorGetStoreLocationsParams
>
export const VendorGetStoreLocationsParams = createFindParams({
  offset: 0,
  limit: 50,
})

const geoJsonPolygonSchema = z.object({
  type: z.literal("Polygon"),
  coordinates: z
    .array(
      z
        .array(
          z.tuple([
            z.number().min(-180).max(180),
            z.number().min(-90).max(90),
          ])
        )
        .min(3)
    )
    .min(1),
})

const nativeDeliveryAreaBaseSchema = z.object({
  id: z.string().optional(),
  area_name: z.preprocess(
    (val: unknown) => (typeof val === "string" ? val.trim() : val),
    z.string().min(1)
  ),
  area_type: z.nativeEnum(StoreDeliveryAreaType),
  is_active: z.boolean().optional(),
  center_lat: z.number().min(-90).max(90).nullish(),
  center_lng: z.number().min(-180).max(180).nullish(),
  radius_km: z.number().positive().max(500).nullish(),
  polygon: geoJsonPolygonSchema.nullish(),
  postal_codes: z.array(z.string().trim().min(1).max(20)).nullish(),
  metadata: z.record(z.unknown()).nullable().optional(),
})

function validateNativeDeliveryAreaGeometry(
  data: z.infer<typeof nativeDeliveryAreaBaseSchema>,
  ctx: z.RefinementCtx
) {
  if (data.area_type === StoreDeliveryAreaType.RADIUS) {
    if (
      typeof data.center_lat !== "number" ||
      typeof data.center_lng !== "number" ||
      typeof data.radius_km !== "number" ||
      data.radius_km <= 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Radius areas require center_lat, center_lng, and radius_km > 0.",
        path: ["radius_km"],
      })
    }
  } else if (data.area_type === StoreDeliveryAreaType.POLYGON) {
    if (!data.polygon?.coordinates?.[0] || data.polygon.coordinates[0].length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Polygon areas require at least 3 boundary coordinates.",
        path: ["polygon"],
      })
    }
  } else if (data.area_type === StoreDeliveryAreaType.PINCODES) {
    if (!data.postal_codes || data.postal_codes.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Pincode areas require at least one postal code.",
        path: ["postal_codes"],
      })
    }
  }
}

const locationDeliveryAreaSchema = nativeDeliveryAreaBaseSchema.superRefine(
  validateNativeDeliveryAreaGeometry
)

// POST /vendor/store-onboarding/:id/locations
export type VendorCreateStoreLocationType = z.infer<
  typeof VendorCreateStoreLocation
>
export const VendorCreateStoreLocation = z.object({
  name: z.preprocess(
    (val: unknown) => (typeof val === "string" ? val.trim() : val),
    z.string().min(1)
  ),
  address: storeLocationAddressSchema.optional(),
  is_active: z.boolean().optional(),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  commerce_type: z.nativeEnum(StoreCommerceType).nullable().optional(),
  fulfillment_methods: z
    .array(z.nativeEnum(StoreFulfillmentMethod))
    .nullable()
    .optional(),
  delivery_areas: z.array(locationDeliveryAreaSchema).optional(),
  /** Start with this branch's hours, slots and express settings. */
  copy_from_location_id: z.string().min(1).optional(),
})

const openingIntervalSchema = z.object({
  open: z.string().regex(/^\d{2}:\d{2}$/),
  close: z.string().regex(/^\d{2}:\d{2}$/),
})

const openingHoursSchema = z
  .object({
    sun: z.array(openingIntervalSchema).optional(),
    mon: z.array(openingIntervalSchema).optional(),
    tue: z.array(openingIntervalSchema).optional(),
    wed: z.array(openingIntervalSchema).optional(),
    thu: z.array(openingIntervalSchema).optional(),
    fri: z.array(openingIntervalSchema).optional(),
    sat: z.array(openingIntervalSchema).optional(),
  })
  .strict()

const locationKindSchema = z.enum(["store", "hub", "dark_store", "warehouse"])

// POST /vendor/store-onboarding/:id/locations/:location_id
export type VendorUpdateStoreLocationType = z.infer<
  typeof VendorUpdateStoreLocation
>
export const VendorUpdateStoreLocation = z.object({
  name: z.string().optional(),
  address: storeLocationAddressSchema.optional(),
  is_active: z.boolean().optional(),
  is_online_enabled: z.boolean().optional(),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  commerce_type: z.nativeEnum(StoreCommerceType).nullable().optional(),
  fulfillment_methods: z
    .array(z.nativeEnum(StoreFulfillmentMethod))
    .nullable()
    .optional(),
  delivery_areas: z.array(locationDeliveryAreaSchema).optional(),
  opening_hours: openingHoursSchema.nullable().optional(),
  timezone: z.string().min(1).optional(),
  prep_minutes: z.number().int().min(0).max(1440).optional(),
  location_kind: locationKindSchema.optional(),
  within12h_capacity: z.number().int().min(0).nullable().optional(),
  /** Pause new online orders; with `orders_paused_until` the pause ends by itself. */
  orders_paused: z.boolean().optional(),
  orders_paused_until: z.string().datetime({ offset: true }).nullable().optional(),
})

// ---- Native delivery areas ------------------------------------------------

// POST /vendor/store-onboarding/:id/delivery-areas — create a single native area.
export type VendorCreateDeliveryAreaType = z.infer<
  typeof VendorCreateDeliveryArea
>
export const VendorCreateDeliveryArea = nativeDeliveryAreaBaseSchema
  .extend({
    stock_location_id: z.string().nullable().optional(),
  })
  .superRefine(validateNativeDeliveryAreaGeometry)

// POST /vendor/store-onboarding/:id/delivery-areas/:area_id — partial update.
export type VendorUpdateDeliveryAreaType = z.infer<
  typeof VendorUpdateDeliveryArea
>
export const VendorUpdateDeliveryArea = z.object({
  area_name: z.preprocess(
    (val: unknown) => (typeof val === "string" ? val.trim() : val),
    z.string().min(1).optional()
  ),
  area_type: z.nativeEnum(StoreDeliveryAreaType).optional(),
  is_active: z.boolean().optional(),
  center_lat: z.number().min(-90).max(90).nullish(),
  center_lng: z.number().min(-180).max(180).nullish(),
  radius_km: z.number().positive().max(500).nullish(),
  polygon: geoJsonPolygonSchema.nullish(),
  postal_codes: z.array(z.string().trim().min(1).max(20)).nullish(),
  stock_location_id: z.string().nullable().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
})

// POST /vendor/store-onboarding/:id/delivery-areas/test — live coverage check.
export type VendorTestDeliveryAreaType = z.infer<typeof VendorTestDeliveryArea>
export const VendorTestDeliveryArea = z
  .object({
    postal_code: z.string().trim().min(1).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (v) =>
      Boolean(v.postal_code) ||
      (v.latitude !== undefined && v.longitude !== undefined),
    { message: "Provide postal_code or both latitude and longitude." }
  )

export type VendorUpdateStoreType = z.infer<typeof VendorUpdateStore>
export const VendorUpdateStore = z.object({
  // Step 1 — business details (seller-native fields).
  name: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  address: addressSchema.optional(),
  professional_details: professionalDetailsSchema.optional(),
  industry: z.nativeEnum(StoreIndustry).nullable().optional(),
  commerce_type: z.nativeEnum(StoreCommerceType).nullable().optional(),
  fulfillment_methods: z.array(z.nativeEnum(StoreFulfillmentMethod)).nullable().optional(),
  storefront_template: z.string().nullable().optional(),
  owner_handle: z.string().optional(),
  payment_config: paymentConfigSchema.optional(),
  // Multiple accounts (many-of-same-type). Legacy singular `payment_gateway`
  // still accepted and folded into the array by the handler.
  payment_gateways: z.array(paymentGatewaySchema).optional(),
  payment_gateway: paymentGatewaySchema.optional(),
  order_statuses: z.array(orderStatusSchema).optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
}).superRefine(validateGstinForCountry)
