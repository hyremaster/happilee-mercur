import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  GeoJsonPolygon,
  MercurModules,
  StoreCommerceType,
  StoreDeliveryAreaType,
  StoreFulfillmentMethod,
  StoreIndustry,
  StoreOnboardingDraftStatus,
  StoreOrderStatusType,
  StorePaymentGatewayType,
  StorePaymentGatewayCredentials,
} from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../../../../modules/marketplace-profile/service"
import { submitStoreDraftWorkflow } from "../../../../../../workflows/marketplace-profile"
import { assertDraftOwnership, sanitizeStoreProfile } from "../../../helpers"

const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {}

const asString = (v: unknown): string | undefined =>
  typeof v === "string" ? v : undefined

// POST /vendor/store-onboarding/drafts/:draft_id/submit — materialize the store.
export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const draft = await assertDraftOwnership(req, req.params.draft_id)

  if (draft.status === StoreOnboardingDraftStatus.SUBMITTED) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This draft has already been submitted."
    )
  }

  const data = asObject(draft.draft_data)
  const business = asObject(data.business)
  const commerce = asObject(data.commerce)
  const fulfillment = asObject(data.fulfillment)
  const storefront = asObject(data.storefront)

  const name = asString(business.name)
  const email = asString(business.email)
  if (!name || !email) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Business details (name, email) are required before submitting."
    )
  }

  // The originating Happilee project id (`happilee_<project_id>`) is seeded onto
  // the draft's metadata by the SSO route. Carry it onto the materialized seller
  // as `external_id` so a subsequent SSO login for the same project finds this
  // store instead of spawning a duplicate draft. (Unique per non-null value.)
  const externalId = asString(asObject(draft.metadata).happilee_external_id)

  // Guard: one active store per Happilee project. If a seller already claims this
  // external_id, reject before running the create workflow — otherwise the DB
  // partial-unique index on external_id surfaces as a raw 500. This also blocks a
  // second draft for an already-materialized project from being submitted.
  if (externalId) {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data: existingSellers } = await query.graph({
      entity: "seller",
      fields: ["id"],
      filters: { external_id: externalId },
    })
    if (existingSellers.length > 0) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "A store already exists for this Happilee project."
      )
    }
  }

  const handle = asString(storefront.handle) ?? asString(business.handle)
  const ownerHandle =
    asString(business.owner_handle) ?? asString(storefront.owner_handle)
  // Figma step 1 has no currency field; default until it is finalized.
  const currencyCode = asString(business.currency_code) ?? "inr"

  const payment = data.payment
    ? asObject(data.payment)
    : asObject(fulfillment.payment)

  // Payment gateways (credentials, many-of-same-type) — step 3, under
  // fulfillment.payment_gateways. Legacy singular `payment_gateway` (either
  // top-level or under fulfillment) is folded into the array.
  const gatewaySources: unknown[] = Array.isArray(fulfillment.payment_gateways)
    ? (fulfillment.payment_gateways as unknown[])
    : Array.isArray(data.payment_gateways)
      ? (data.payment_gateways as unknown[])
      : [data.payment_gateway ?? fulfillment.payment_gateway]

  const paymentGateways = gatewaySources
    .map((raw) => {
      const gatewayRaw = asObject(raw)
      const gatewayCreds = asObject(gatewayRaw.credentials)
      if (!asString(gatewayRaw.gateway) || !asString(gatewayCreds.key_id)) {
        return null
      }
      return {
        gateway: gatewayRaw.gateway as StorePaymentGatewayType,
        label: asString(gatewayRaw.label) ?? "default",
        is_active:
          typeof gatewayRaw.is_active === "boolean"
            ? gatewayRaw.is_active
            : true,
        credentials: {
          key_id: String(gatewayCreds.key_id),
          key_secret: asString(gatewayCreds.key_secret) ?? "",
          ...(asString(gatewayCreds.webhook_secret)
            ? { webhook_secret: String(gatewayCreds.webhook_secret) }
            : {}),
        } as StorePaymentGatewayCredentials,
        metadata:
          (gatewayRaw.metadata as Record<string, unknown> | undefined) ?? null,
      }
    })
    .filter(
      (g): g is NonNullable<typeof g> => g !== null
    )
  const locations = Array.isArray(fulfillment.locations)
    ? (fulfillment.locations as Record<string, unknown>[])
    : Array.isArray(data.locations)
      ? (data.locations as Record<string, unknown>[])
      : []

  // SSO-created drafts carry the Happilee key in their own column; drafts
  // started from the dashboard wizard don't, so fall back to the key bound to
  // this identity by SSO — the same key the wizard used to list delivery areas.
  let happileeApiKey = draft.happilee_api_key ?? null
  if (!happileeApiKey && req.auth_context?.auth_identity_id) {
    const profileService = req.scope.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const [identityKey] = await profileService.listHappileeIdentityKeys(
      { auth_identity_id: req.auth_context.auth_identity_id },
      { take: 1 }
    )
    happileeApiKey = identityKey?.happilee_api_key ?? null
  }

  const parseNativeAreas = (raw: unknown) => {
    if (!Array.isArray(raw)) return []
    return (raw as Record<string, unknown>[])
      .map((a) => ({
        area_name: asString(a.area_name) ?? "",
        area_type: asString(a.area_type) as StoreDeliveryAreaType | undefined,
        is_active: typeof a.is_active === "boolean" ? a.is_active : true,
        center_lat: typeof a.center_lat === "number" ? a.center_lat : null,
        center_lng: typeof a.center_lng === "number" ? a.center_lng : null,
        radius_km: typeof a.radius_km === "number" ? a.radius_km : null,
        polygon: (a.polygon as GeoJsonPolygon | null | undefined) ?? null,
        postal_codes: Array.isArray(a.postal_codes)
          ? a.postal_codes.filter((c): c is string => typeof c === "string")
          : null,
        metadata: (a.metadata as Record<string, unknown> | undefined) ?? null,
      }))
      .filter((a): a is typeof a & { area_type: StoreDeliveryAreaType } =>
        Boolean(a.area_name && a.area_type)
      )
  }

  const parsedLocations = locations.map((l) => {
    const rawAreas = parseNativeAreas(l.delivery_areas)

    return {
      name: asString(l.name) ?? "",
      address: asObject(l.address),
      is_active: typeof l.is_active === "boolean" ? l.is_active : true,
      latitude: typeof l.latitude === "number" ? l.latitude : null,
      longitude: typeof l.longitude === "number" ? l.longitude : null,
      commerce_type:
        (asString(l.commerce_type) as StoreCommerceType | undefined) ?? null,
      fulfillment_methods: Array.isArray(l.fulfillment_methods)
        ? (l.fulfillment_methods.filter(
            (m): m is StoreFulfillmentMethod => typeof m === "string"
          ) as StoreFulfillmentMethod[])
        : null,
      delivery_areas: rawAreas.length ? rawAreas : null,
    }
  })

  // Roll up store-level commerce_type & fulfillment_methods from per-location
  // configs when not set directly on step 2 (backward-compatible with older drafts).
  const rolledCommerceTypes = new Set(
    parsedLocations
      .map((l) => l.commerce_type)
      .filter((ct): ct is StoreCommerceType => !!ct)
  )
  const rolledCommerceType: StoreCommerceType | null =
    (commerce.commerce_type as StoreCommerceType | undefined) ??
    (rolledCommerceTypes.has(StoreCommerceType.LOCAL_DELIVERY)
      ? StoreCommerceType.LOCAL_DELIVERY
      : rolledCommerceTypes.has(StoreCommerceType.ECOMMERCE_SHIPPING)
        ? StoreCommerceType.ECOMMERCE_SHIPPING
        : null)

  const rolledMethods = new Set<StoreFulfillmentMethod>()
  for (const loc of parsedLocations) {
    for (const m of loc.fulfillment_methods ?? []) {
      rolledMethods.add(m)
    }
  }
  const rolledFulfillmentMethods: StoreFulfillmentMethod[] | null =
    Array.isArray(commerce.fulfillment_methods) &&
    commerce.fulfillment_methods.length > 0
      ? (commerce.fulfillment_methods as StoreFulfillmentMethod[])
      : rolledMethods.size > 0
        ? [...rolledMethods]
        : null

  const { result } = await submitStoreDraftWorkflow(req.scope).run({
    input: {
      draft_id: draft.id,
      auth_identity_id: req.auth_context.auth_identity_id,
      member_id: req.auth_context.actor_id || undefined,
      member_email: email,
      seller: {
        name,
        email,
        currency_code: currencyCode,
        handle,
        phone: asString(business.phone) ?? null,
        description: asString(business.description) ?? null,
        ...(externalId ? { external_id: externalId } : {}),
      },
      address: business.address as Record<string, unknown> | undefined,
      professional_details: business.professional_details as
        | Record<string, unknown>
        | undefined,
      owner_handle: ownerHandle,
      store_profile: {
        industry: (business.industry as StoreIndustry | undefined) ?? null,
        commerce_type: rolledCommerceType,
        fulfillment_methods: rolledFulfillmentMethods,
        storefront_template:
          (storefront.storefront_template as string | undefined) ?? null,
        // Secret seeded server-side from the SSO token (dedicated draft column,
        // not draft_data) — carried into store_profile on submit.
        happilee_api_key: happileeApiKey,
      },
      payment: Object.keys(payment).length
        ? (payment as {
            online_enabled?: boolean
            payment_provider_id?: string | null
            cod_enabled?: boolean
            cod_min_amount?: number | null
            cod_max_amount?: number | null
            currency_code?: string | null
          })
        : null,
      order_statuses: Array.isArray(commerce.order_statuses)
        ? (commerce.order_statuses as {
            status: StoreOrderStatusType
            display_name: string
            color?: string | null
            is_active?: boolean
            is_required?: boolean
            rank?: number
          }[])
        : null,
      locations: parsedLocations,
      delivery_areas: parseNativeAreas(commerce.delivery_areas),
      payment_gateways: paymentGateways.length ? paymentGateways : null,
    },
  })

  const { seller } = result as {
    seller: { id: string }
    store_profile?: { happilee_api_key?: unknown }
  }

  // Owner @handle (member_profile) upsert — mirrors the M2 create route. The
  // owner member may have been created during submit, so resolve it from the
  // seller ownership link when the request had no member yet.
  if (ownerHandle) {
    let memberId = req.auth_context.actor_id
    if (!memberId) {
      const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
      const { data: sellerMembers } = await query.graph({
        entity: "seller_member",
        fields: ["member_id"],
        filters: { seller_id: seller.id, is_owner: true },
      })
      memberId = sellerMembers[0]?.member_id ?? null
    }

    if (memberId) {
      const service = req.scope.resolve<MarketplaceProfileModuleService>(
        MercurModules.MARKETPLACE_PROFILE
      )
      const [existing] = await service.listMemberProfiles({
        member_id: memberId,
      })
      if (existing) {
        await service.updateMemberProfiles({
          id: existing.id,
          handle: ownerHandle,
        })
      } else {
        await service.createMemberProfiles({
          member_id: memberId,
          handle: ownerHandle,
        })
      }
    }
  }

  const { store_profile, ...restStore } = result as {
    store_profile?: { happilee_api_key?: unknown }
    [key: string]: unknown
  }
  res.status(201).json({
    store: { ...restStore, store_profile: sanitizeStoreProfile(store_profile) },
    seller_id: seller.id,
  })
}
