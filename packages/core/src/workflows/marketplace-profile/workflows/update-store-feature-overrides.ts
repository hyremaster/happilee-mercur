import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"
import {
  MercurModules,
  ResolvedStoreFeaturesResponse,
  StoreFeatureKey,
  StoreFeatureOverrides,
  StoreFeatureOverridesInput,
  isStoreFeatureKey,
  normalizeFeatureOverrides,
  resolveStoreFeatures,
} from "@mercurjs/types"

import MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { invalidateSellerNavigationCache } from "../../storefront-nav/utils/nav-cache"

export type UpdateStoreFeatureOverridesInput = {
  seller_id: string
  overrides: StoreFeatureOverridesInput
}

type UpsertCompensation =
  | { action: "delete"; profile_id: string }
  | {
      action: "restore"
      profile_id: string
      previous_overrides: Record<string, unknown> | null
    }

const upsertStoreFeatureOverridesStep = createStep(
  "upsert-store-feature-overrides",
  async (input: UpdateStoreFeatureOverridesInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data: sellers } = await query.graph({
      entity: "seller",
      fields: ["id"],
      filters: { id: input.seller_id },
    })

    if (!sellers.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Seller with id: ${input.seller_id} was not found`
      )
    }

    for (const key of Object.keys(input.overrides ?? {})) {
      if (!isStoreFeatureKey(key)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Unknown store feature key: ${key}`
        )
      }
    }

    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )

    const [existing] = await service.listStoreProfiles(
      { seller_id: input.seller_id },
      { take: 1 }
    )

    const currentOverrides: StoreFeatureOverrides = normalizeFeatureOverrides(
      existing?.feature_overrides
    )
    const nextOverrides: StoreFeatureOverrides = { ...currentOverrides }

    for (const [rawKey, value] of Object.entries(input.overrides ?? {})) {
      const key = rawKey as StoreFeatureKey
      if (value === null) {
        delete nextOverrides[key]
      } else if (typeof value === "boolean") {
        nextOverrides[key] = value
      }
    }

    const storedOverrides = Object.keys(nextOverrides).length
      ? nextOverrides
      : null

    let industry: string | null = existing?.industry ?? null
    let compensation: UpsertCompensation

    if (existing) {
      await service.updateStoreProfiles({
        id: existing.id,
        feature_overrides: storedOverrides,
      })
      compensation = {
        action: "restore",
        profile_id: existing.id,
        previous_overrides:
          (existing.feature_overrides as Record<string, unknown> | null) ?? null,
      }
    } else {
      const created = await service.createStoreProfiles({
        seller_id: input.seller_id,
        feature_overrides: storedOverrides,
      })
      industry = created.industry ?? null
      compensation = {
        action: "delete",
        profile_id: created.id,
      }
    }

    invalidateSellerNavigationCache(input.seller_id)

    const resolved = resolveStoreFeatures(industry, storedOverrides)
    const response: ResolvedStoreFeaturesResponse = {
      seller_id: input.seller_id,
      ...resolved,
    }

    return new StepResponse(response, compensation)
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    if (compensation.action === "delete") {
      await service.deleteStoreProfiles(compensation.profile_id)
    } else {
      await service.updateStoreProfiles({
        id: compensation.profile_id,
        feature_overrides: compensation.previous_overrides,
      })
    }
  }
)

export const updateStoreFeatureOverridesWorkflow = createWorkflow(
  "update-store-feature-overrides",
  (input: UpdateStoreFeatureOverridesInput) => {
    const result = upsertStoreFeatureOverridesStep(input)
    return new WorkflowResponse(result)
  }
)
