import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"
import {
  MercurModules,
  ProductRailSource,
  StorefrontSectionDTO,
  StorefrontSectionType,
} from "@mercurjs/types"

import { BrandModuleService } from "../../../modules/brand"
import { StorefrontNavModuleService } from "../../../modules/storefront-nav"
import { invalidateSellerPageCache } from "../utils/page-cache"

const PAGE_SLUG_REGEX = /^[a-z0-9][a-z0-9:_-]{0,119}$/

export function normalizePageSlug(raw: string): string {
  const slug = raw.trim().toLowerCase()
  if (!PAGE_SLUG_REGEX.test(slug)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "page_slug must start with a letter/number and contain only lowercase letters, numbers, ':', '-', or '_'."
    )
  }
  return slug
}

function parseOptionalDate(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") {
    return null
  }
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid schedule timestamp: ${String(value)}`
    )
  }
  return d
}

function assertScheduleWindow(startsAt: Date | null, endsAt: Date | null): void {
  if (startsAt && endsAt && endsAt <= startsAt) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Section ends_at must be later than starts_at."
    )
  }
}

async function validateSectionConfigOwnership(
  container: MedusaContainer,
  sellerId: string,
  type: StorefrontSectionType,
  config: Record<string, unknown>
): Promise<void> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const categoryIds = new Set<string>()
  const brandIds = new Set<string>()
  const productIds = new Set<string>()

  if (type === StorefrontSectionType.CATEGORY_TILES) {
    for (const id of (config.category_ids as string[] | undefined) ?? []) {
      categoryIds.add(id)
    }
  } else if (type === StorefrontSectionType.BRAND_STRIP) {
    for (const id of (config.brand_ids as string[] | undefined) ?? []) {
      brandIds.add(id)
    }
  } else if (type === StorefrontSectionType.ATTRIBUTE_TILES) {
    const handle = config.attribute_handle
    if (typeof handle !== "string" || !handle.trim()) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "attribute_tiles section requires config.attribute_handle."
      )
    }
  } else if (type === StorefrontSectionType.PRODUCT_RAIL) {
    const source = config.source as ProductRailSource | undefined
    if (
      !source ||
      !(Object.values(ProductRailSource) as string[]).includes(source)
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "product_rail section requires a valid config.source."
      )
    }
    if (typeof config.category_id === "string" && config.category_id) {
      categoryIds.add(config.category_id)
    }
    if (typeof config.brand_id === "string" && config.brand_id) {
      brandIds.add(config.brand_id)
    }
    if (source === ProductRailSource.MANUAL) {
      for (const id of (config.product_ids as string[] | undefined) ?? []) {
        productIds.add(id)
      }
    }
  }

  if (categoryIds.size) {
    const { data: catLinks } = await query.graph({
      entity: "product_category_seller",
      fields: ["product_category_id"],
      filters: { seller_id: sellerId },
    })
    const owned = new Set(
      (catLinks as { product_category_id: string }[]).map(
        (l) => l.product_category_id
      )
    )
    for (const id of categoryIds) {
      if (!owned.has(id)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Category '${id}' does not belong to this store.`
        )
      }
    }
  }

  if (brandIds.size) {
    const brandService = container.resolve<BrandModuleService>(
      MercurModules.BRAND
    )
    const ownedBrands = await brandService.listBrands(
      { seller_id: sellerId, id: Array.from(brandIds) },
      { take: null }
    )
    const owned = new Set(ownedBrands.map((b) => b.id))
    for (const id of brandIds) {
      if (!owned.has(id)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Brand '${id}' does not belong to this store.`
        )
      }
    }
  }

  if (productIds.size) {
    const { data: prodLinks } = await query.graph({
      entity: "product_seller",
      fields: ["product_id"],
      filters: { seller_id: sellerId, product_id: Array.from(productIds) },
    })
    const owned = new Set(
      (prodLinks as { product_id: string }[]).map((l) => l.product_id)
    )
    for (const id of productIds) {
      if (!owned.has(id)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Product '${id}' does not belong to this store.`
        )
      }
    }
  }
}

export type CreateStorefrontSectionInput = {
  seller_id: string
  page_slug: string
  type: StorefrontSectionType
  title?: string | null
  subtitle?: string | null
  see_all_url?: string | null
  config?: Record<string, unknown>
  rank?: number
  is_active?: boolean
  starts_at?: Date | string | null
  ends_at?: Date | string | null
}

const createStorefrontSectionStep = createStep(
  "create-storefront-section",
  async (input: CreateStorefrontSectionInput, { container }) => {
    const pageSlug = normalizePageSlug(input.page_slug)
    const startsAt = parseOptionalDate(input.starts_at)
    const endsAt = parseOptionalDate(input.ends_at)
    assertScheduleWindow(startsAt, endsAt)

    const config = input.config ?? {}
    await validateSectionConfigOwnership(
      container,
      input.seller_id,
      input.type,
      config
    )

    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )

    let rank = input.rank
    if (rank === undefined) {
      const existing = await navService.listSellerPageSections(
        input.seller_id,
        pageSlug
      )
      rank = existing.length
    }

    const created = await navService.createStorefrontSections({
      seller_id: input.seller_id,
      page_slug: pageSlug,
      type: input.type,
      title: input.title ?? null,
      subtitle: input.subtitle ?? null,
      see_all_url: input.see_all_url ?? null,
      config,
      rank,
      is_active: input.is_active ?? true,
      starts_at: startsAt,
      ends_at: endsAt,
    })

    invalidateSellerPageCache(input.seller_id)

    return new StepResponse(created as unknown as StorefrontSectionDTO, {
      id: created.id,
      seller_id: input.seller_id,
    })
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )
    await navService.deleteStorefrontSections(compensation.id)
    invalidateSellerPageCache(compensation.seller_id)
  }
)

export const createStorefrontSectionWorkflow = createWorkflow(
  "create-storefront-section",
  (input: CreateStorefrontSectionInput) => {
    const section = createStorefrontSectionStep(input)
    return new WorkflowResponse(section)
  }
)

export type UpdateStorefrontSectionInput = {
  seller_id: string
  page_slug: string
  id: string
  type?: StorefrontSectionType
  title?: string | null
  subtitle?: string | null
  see_all_url?: string | null
  config?: Record<string, unknown>
  rank?: number
  is_active?: boolean
  starts_at?: Date | string | null
  ends_at?: Date | string | null
}

const updateStorefrontSectionStep = createStep(
  "update-storefront-section",
  async (input: UpdateStorefrontSectionInput, { container }) => {
    const pageSlug = normalizePageSlug(input.page_slug)
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )

    const [existing] = await navService.listStorefrontSections(
      { id: input.id, seller_id: input.seller_id, page_slug: pageSlug },
      { take: 1 }
    )
    if (!existing) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Section '${input.id}' was not found on page '${pageSlug}'.`
      )
    }

    const nextType = (input.type ?? existing.type) as StorefrontSectionType
    const nextConfig =
      input.config !== undefined
        ? input.config
        : ((existing.config as Record<string, unknown>) ?? {})
    const nextStartsAt =
      input.starts_at !== undefined
        ? parseOptionalDate(input.starts_at)
        : existing.starts_at
          ? new Date(existing.starts_at)
          : null
    const nextEndsAt =
      input.ends_at !== undefined
        ? parseOptionalDate(input.ends_at)
        : existing.ends_at
          ? new Date(existing.ends_at)
          : null

    assertScheduleWindow(nextStartsAt, nextEndsAt)
    if (input.type !== undefined || input.config !== undefined) {
      await validateSectionConfigOwnership(
        container,
        input.seller_id,
        nextType,
        nextConfig
      )
    }

    const patch: Record<string, unknown> = { id: existing.id }
    if (input.type !== undefined) patch.type = input.type
    if (input.title !== undefined) patch.title = input.title
    if (input.subtitle !== undefined) patch.subtitle = input.subtitle
    if (input.see_all_url !== undefined) patch.see_all_url = input.see_all_url
    if (input.config !== undefined) patch.config = input.config
    if (input.rank !== undefined) patch.rank = input.rank
    if (input.is_active !== undefined) patch.is_active = input.is_active
    if (input.starts_at !== undefined) patch.starts_at = nextStartsAt
    if (input.ends_at !== undefined) patch.ends_at = nextEndsAt

    const updated = await navService.updateStorefrontSections(patch)
    invalidateSellerPageCache(input.seller_id)

    return new StepResponse(updated as unknown as StorefrontSectionDTO, {
      id: existing.id,
      seller_id: input.seller_id,
      previous: {
        type: existing.type,
        title: existing.title,
        subtitle: existing.subtitle,
        see_all_url: existing.see_all_url,
        config: existing.config,
        rank: existing.rank,
        is_active: existing.is_active,
        starts_at: existing.starts_at,
        ends_at: existing.ends_at,
      },
    })
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )
    await navService.updateStorefrontSections({
      id: compensation.id,
      ...compensation.previous,
    })
    invalidateSellerPageCache(compensation.seller_id)
  }
)

export const updateStorefrontSectionWorkflow = createWorkflow(
  "update-storefront-section",
  (input: UpdateStorefrontSectionInput) => {
    const section = updateStorefrontSectionStep(input)
    return new WorkflowResponse(section)
  }
)

export type DeleteStorefrontSectionInput = {
  seller_id: string
  page_slug: string
  id: string
}

const deleteStorefrontSectionStep = createStep(
  "delete-storefront-section",
  async (input: DeleteStorefrontSectionInput, { container }) => {
    const pageSlug = normalizePageSlug(input.page_slug)
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )

    const [existing] = await navService.listStorefrontSections(
      { id: input.id, seller_id: input.seller_id, page_slug: pageSlug },
      { take: 1 }
    )
    if (!existing) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Section '${input.id}' was not found on page '${pageSlug}'.`
      )
    }

    await navService.softDeleteStorefrontSections([existing.id])
    invalidateSellerPageCache(input.seller_id)

    return new StepResponse(
      { id: existing.id, deleted: true },
      { id: existing.id, seller_id: input.seller_id }
    )
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )
    await navService.restoreStorefrontSections([compensation.id])
    invalidateSellerPageCache(compensation.seller_id)
  }
)

export const deleteStorefrontSectionWorkflow = createWorkflow(
  "delete-storefront-section",
  (input: DeleteStorefrontSectionInput) => {
    const result = deleteStorefrontSectionStep(input)
    return new WorkflowResponse(result)
  }
)

export type ReorderStorefrontSectionsInput = {
  seller_id: string
  page_slug: string
  section_ids: string[]
}

const reorderStorefrontSectionsStep = createStep(
  "reorder-storefront-sections",
  async (input: ReorderStorefrontSectionsInput, { container }) => {
    const pageSlug = normalizePageSlug(input.page_slug)
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )

    const existing = await navService.listSellerPageSections(
      input.seller_id,
      pageSlug
    )
    const byId = new Map(existing.map((s) => [s.id, s]))

    const orderedUniqueIds = Array.from(new Set(input.section_ids))
    for (const id of orderedUniqueIds) {
      if (!byId.has(id)) {
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          `Section '${id}' was not found on page '${pageSlug}'.`
        )
      }
    }

    const remainingIds = existing
      .map((s) => s.id)
      .filter((id) => !orderedUniqueIds.includes(id))
    const finalOrder = [...orderedUniqueIds, ...remainingIds]

    const previousRanks = existing.map((s) => ({ id: s.id, rank: s.rank }))

    await navService.updateStorefrontSections(
      finalOrder.map((id, idx) => ({ id, rank: idx }))
    )

    const updated = await navService.listSellerPageSections(
      input.seller_id,
      pageSlug
    )
    invalidateSellerPageCache(input.seller_id)

    return new StepResponse(updated as unknown as StorefrontSectionDTO[], {
      seller_id: input.seller_id,
      previous_ranks: previousRanks,
    })
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )
    if (compensation.previous_ranks.length) {
      await navService.updateStorefrontSections(compensation.previous_ranks)
    }
    invalidateSellerPageCache(compensation.seller_id)
  }
)

export const reorderStorefrontSectionsWorkflow = createWorkflow(
  "reorder-storefront-sections",
  (input: ReorderStorefrontSectionsInput) => {
    const sections = reorderStorefrontSectionsStep(input)
    return new WorkflowResponse(sections)
  }
)
