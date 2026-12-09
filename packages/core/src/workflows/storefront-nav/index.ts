import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"
import {
  CategoryMerchandisingDTO,
  MegaMenuMode,
  MegaMenuSourceType,
  MegaMenuTargetType,
  MercurModules,
} from "@mercurjs/types"

import { BrandModuleService } from "../../modules/brand"
import { StorefrontNavModuleService } from "../../modules/storefront-nav"
import { invalidateSellerNavigationCache } from "./utils/nav-cache"
import { listAttributesForSeller } from "./utils/seller-attributes"

export type UpsertMegaMenuItemInput = {
  target_type: MegaMenuTargetType
  target_id?: string | null
  label_override?: string | null
  href_override?: string | null
  rank?: number
}

export type UpsertMegaMenuSectionInput = {
  title: string
  source_type: MegaMenuSourceType
  attribute_handle?: string | null
  mode?: MegaMenuMode
  max_items?: number
  show_view_all?: boolean
  rank?: number
  is_active?: boolean
  items?: UpsertMegaMenuItemInput[]
}

export type UpsertCategoryMerchandisingInput = {
  seller_id: string
  product_category_id: string
  nav_label?: string | null
  show_in_nav?: boolean
  show_in_home_tiles?: boolean
  nav_rank?: number
  tile_image_url?: string | null
  mega_image_url?: string | null
  accent_tint?: string | null
  mega_cta_url?: string | null
  metadata?: Record<string, unknown> | null
  sections?: UpsertMegaMenuSectionInput[]
}

export type DeleteCategoryMerchandisingInput = {
  seller_id: string
  product_category_id: string
}

type SavedSectionSnapshot = {
  title: string
  source_type: string
  attribute_handle: string | null
  mode: string
  max_items: number
  show_view_all: boolean
  rank: number
  is_active: boolean
  items: {
    target_type: string
    target_id: string | null
    label_override: string | null
    href_override: string | null
    rank: number
  }[]
}

type UpsertCompensation =
  | { action: "delete"; id: string; seller_id: string }
  | {
      action: "restore"
      id: string
      seller_id: string
      previous_fields: Record<string, unknown>
      previous_sections: SavedSectionSnapshot[]
    }

const upsertCategoryMerchandisingStep = createStep(
  "upsert-category-merchandising",
  async (input: UpsertCategoryMerchandisingInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const brandService = container.resolve<BrandModuleService>(
      MercurModules.BRAND
    )
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )

    // 1. Verify the target category belongs to this seller.
    const { data: catLinks } = await query.graph({
      entity: "product_category_seller",
      fields: ["product_category_id"],
      filters: { seller_id: input.seller_id },
    })
    const ownedCategoryIds = new Set(
      (catLinks as { product_category_id: string }[]).map(
        (l) => l.product_category_id
      )
    )
    if (!ownedCategoryIds.has(input.product_category_id)) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Category '${input.product_category_id}' was not found for this store.`
      )
    }

    // 2. Validate curated targets across all submitted sections.
    const sectionsInput = input.sections
    if (sectionsInput?.length) {
      const brandTargets = new Set<string>()
      const attrValTargets = new Set<string>()

      for (const sec of sectionsInput) {
        if (
          sec.source_type === MegaMenuSourceType.ATTRIBUTE_VALUES &&
          (sec.mode ?? MegaMenuMode.CURATED) === MegaMenuMode.AUTO &&
          !sec.attribute_handle?.trim()
        ) {
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            `Section '${sec.title}' requires attribute_handle when source_type is 'attribute_values' in auto mode.`
          )
        }
        for (const item of sec.items ?? []) {
          if (item.target_type === MegaMenuTargetType.CATEGORY) {
            if (!item.target_id || !ownedCategoryIds.has(item.target_id)) {
              throw new MedusaError(
                MedusaError.Types.INVALID_DATA,
                `Curated category '${item.target_id ?? ""}' does not belong to this store.`
              )
            }
          } else if (item.target_type === MegaMenuTargetType.BRAND) {
            if (!item.target_id) {
              throw new MedusaError(
                MedusaError.Types.INVALID_DATA,
                "Brand mega-menu item requires target_id."
              )
            }
            brandTargets.add(item.target_id)
          } else if (item.target_type === MegaMenuTargetType.ATTRIBUTE_VALUE) {
            if (!item.target_id) {
              throw new MedusaError(
                MedusaError.Types.INVALID_DATA,
                "Attribute value mega-menu item requires target_id."
              )
            }
            attrValTargets.add(item.target_id)
          } else if (item.target_type === MegaMenuTargetType.URL) {
            if (!item.href_override?.trim()) {
              throw new MedusaError(
                MedusaError.Types.INVALID_DATA,
                "URL mega-menu item requires href_override."
              )
            }
          }
        }
      }

      if (brandTargets.size > 0) {
        const ownedBrands = await brandService.listBrands(
          { seller_id: input.seller_id, id: Array.from(brandTargets) },
          { take: null }
        )
        const ownedBrandIds = new Set(ownedBrands.map((b) => b.id))
        for (const id of brandTargets) {
          if (!ownedBrandIds.has(id)) {
            throw new MedusaError(
              MedusaError.Types.INVALID_DATA,
              `Curated brand '${id}' does not belong to this store.`
            )
          }
        }
      }

      if (attrValTargets.size > 0) {
        const attrs = await listAttributesForSeller(container, input.seller_id)
        const allowedPvIds = new Set<string>()
        for (const attr of attrs) {
          for (const pv of attr.possible_values) {
            allowedPvIds.add(pv.id)
          }
        }
        for (const id of attrValTargets) {
          if (!allowedPvIds.has(id)) {
            throw new MedusaError(
              MedusaError.Types.INVALID_DATA,
              `Curated attribute value '${id}' is not accessible to this store.`
            )
          }
        }
      }
    }

    // 3. Upsert CategoryMerchandising + replace sections/items if provided.
    const existing = await navService.findCategoryMerchandisingWithSections(
      input.seller_id,
      input.product_category_id
    )

    let merchId: string
    let compensation: UpsertCompensation

    if (existing) {
      const prevSections: SavedSectionSnapshot[] = (
        (existing.sections as unknown as {
          title: string
          source_type: string
          attribute_handle: string | null
          mode: string
          max_items: number
          show_view_all: boolean
          rank: number
          is_active: boolean
          items?: {
            target_type: string
            target_id: string | null
            label_override: string | null
            href_override: string | null
            rank: number
          }[]
        }[]) ?? []
      ).map((s) => ({
        title: s.title,
        source_type: s.source_type,
        attribute_handle: s.attribute_handle ?? null,
        mode: s.mode,
        max_items: s.max_items,
        show_view_all: s.show_view_all,
        rank: s.rank,
        is_active: s.is_active,
        items: (s.items ?? []).map((it) => ({
          target_type: it.target_type,
          target_id: it.target_id ?? null,
          label_override: it.label_override ?? null,
          href_override: it.href_override ?? null,
          rank: it.rank,
        })),
      }))

      compensation = {
        action: "restore",
        id: existing.id,
        seller_id: input.seller_id,
        previous_fields: {
          nav_label: existing.nav_label,
          show_in_nav: existing.show_in_nav,
          show_in_home_tiles: existing.show_in_home_tiles,
          nav_rank: existing.nav_rank,
          tile_image_url: existing.tile_image_url,
          mega_image_url: existing.mega_image_url,
          accent_tint: existing.accent_tint,
          mega_cta_url: existing.mega_cta_url,
          metadata: existing.metadata,
        },
        previous_sections: prevSections,
      }

      const patch: Record<string, unknown> = { id: existing.id }
      if (input.nav_label !== undefined) patch.nav_label = input.nav_label
      if (input.show_in_nav !== undefined) patch.show_in_nav = input.show_in_nav
      if (input.show_in_home_tiles !== undefined)
        patch.show_in_home_tiles = input.show_in_home_tiles
      if (input.nav_rank !== undefined) patch.nav_rank = input.nav_rank
      if (input.tile_image_url !== undefined)
        patch.tile_image_url = input.tile_image_url
      if (input.mega_image_url !== undefined)
        patch.mega_image_url = input.mega_image_url
      if (input.accent_tint !== undefined) patch.accent_tint = input.accent_tint
      if (input.mega_cta_url !== undefined)
        patch.mega_cta_url = input.mega_cta_url
      if (input.metadata !== undefined) patch.metadata = input.metadata

      await navService.updateCategoryMerchandisings(patch)
      merchId = existing.id

      if (sectionsInput !== undefined) {
        const oldSectionIds = (
          (existing.sections as unknown as { id: string }[]) ?? []
        ).map((s) => s.id)
        if (oldSectionIds.length) {
          await navService.deleteMegaMenuSections(oldSectionIds)
        }
      }
    } else {
      const created = await navService.createCategoryMerchandisings({
        seller_id: input.seller_id,
        product_category_id: input.product_category_id,
        nav_label: input.nav_label ?? null,
        show_in_nav: input.show_in_nav ?? true,
        show_in_home_tiles: input.show_in_home_tiles ?? true,
        nav_rank: input.nav_rank ?? 0,
        tile_image_url: input.tile_image_url ?? null,
        mega_image_url: input.mega_image_url ?? null,
        accent_tint: input.accent_tint ?? null,
        mega_cta_url: input.mega_cta_url ?? null,
        metadata: input.metadata ?? null,
      })
      merchId = created.id
      compensation = {
        action: "delete",
        id: created.id,
        seller_id: input.seller_id,
      }
    }

    if (sectionsInput !== undefined && sectionsInput.length > 0) {
      const createdSections = await navService.createMegaMenuSections(
        sectionsInput.map((sec, idx) => ({
          category_merchandising_id: merchId,
          title: sec.title.trim(),
          source_type: sec.source_type,
          attribute_handle: sec.attribute_handle?.trim().toLowerCase() || null,
          mode: sec.mode ?? MegaMenuMode.CURATED,
          max_items: sec.max_items ?? 8,
          show_view_all: sec.show_view_all ?? false,
          rank: sec.rank ?? idx,
          is_active: sec.is_active ?? true,
        }))
      )

      const itemRows: {
        section_id: string
        target_type: MegaMenuTargetType
        target_id: string | null
        label_override: string | null
        href_override: string | null
        rank: number
      }[] = []

      createdSections.forEach((createdSec, secIdx) => {
        const srcItems = sectionsInput[secIdx].items ?? []
        srcItems.forEach((it, itemIdx) => {
          itemRows.push({
            section_id: createdSec.id,
            target_type: it.target_type,
            target_id: it.target_id ?? null,
            label_override: it.label_override ?? null,
            href_override: it.href_override ?? null,
            rank: it.rank ?? itemIdx,
          })
        })
      })

      if (itemRows.length) {
        await navService.createMegaMenuItems(itemRows)
      }
    }

    const updated = await navService.findCategoryMerchandisingWithSections(
      input.seller_id,
      input.product_category_id
    )
    invalidateSellerNavigationCache(input.seller_id)

    return new StepResponse(
      updated as unknown as CategoryMerchandisingDTO,
      compensation
    )
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )
    if (compensation.action === "delete") {
      await navService.deleteCategoryMerchandisings(compensation.id)
    } else {
      await navService.updateCategoryMerchandisings({
        id: compensation.id,
        ...compensation.previous_fields,
      })
      const currentSections = await navService.listMegaMenuSections(
        { category_merchandising_id: compensation.id },
        { take: null }
      )
      if (currentSections.length) {
        await navService.deleteMegaMenuSections(
          currentSections.map((s) => s.id)
        )
      }
      if (compensation.previous_sections.length) {
        const restoredSections = await navService.createMegaMenuSections(
          compensation.previous_sections.map((s) => ({
            category_merchandising_id: compensation.id,
            title: s.title,
            source_type: s.source_type as MegaMenuSourceType,
            attribute_handle: s.attribute_handle,
            mode: s.mode as MegaMenuMode,
            max_items: s.max_items,
            show_view_all: s.show_view_all,
            rank: s.rank,
            is_active: s.is_active,
          }))
        )
        const restoredItems: {
          section_id: string
          target_type: MegaMenuTargetType
          target_id: string | null
          label_override: string | null
          href_override: string | null
          rank: number
        }[] = []
        restoredSections.forEach((sec, idx) => {
          for (const it of compensation.previous_sections[idx].items) {
            restoredItems.push({
              section_id: sec.id,
              target_type: it.target_type as MegaMenuTargetType,
              target_id: it.target_id,
              label_override: it.label_override,
              href_override: it.href_override,
              rank: it.rank,
            })
          }
        })
        if (restoredItems.length) {
          await navService.createMegaMenuItems(restoredItems)
        }
      }
    }
    invalidateSellerNavigationCache(compensation.seller_id)
  }
)

export const upsertCategoryMerchandisingWorkflow = createWorkflow(
  "upsert-category-merchandising",
  (input: UpsertCategoryMerchandisingInput) => {
    const result = upsertCategoryMerchandisingStep(input)
    return new WorkflowResponse(result)
  }
)

const deleteCategoryMerchandisingStep = createStep(
  "delete-category-merchandising",
  async (input: DeleteCategoryMerchandisingInput, { container }) => {
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )

    const existing = await navService.findCategoryMerchandisingWithSections(
      input.seller_id,
      input.product_category_id
    )
    if (!existing) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Navigation config for category '${input.product_category_id}' was not found.`
      )
    }

    await navService.softDeleteCategoryMerchandisings([existing.id])
    invalidateSellerNavigationCache(input.seller_id)

    return new StepResponse(
      { id: existing.id, deleted: true },
      { id: existing.id, seller_id: input.seller_id }
    )
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const navService = container.resolve<StorefrontNavModuleService>(
      MercurModules.STOREFRONT_NAV
    )
    await navService.restoreCategoryMerchandisings([compensation.id])
    invalidateSellerNavigationCache(compensation.seller_id)
  }
)

export const deleteCategoryMerchandisingWorkflow = createWorkflow(
  "delete-category-merchandising",
  (input: DeleteCategoryMerchandisingInput) => {
    const result = deleteCategoryMerchandisingStep(input)
    return new WorkflowResponse(result)
  }
)

export * from "./utils/category-tree"
export * from "./utils/nav-cache"
export * from "./utils/page-cache"
export * from "./utils/resolve-navigation"
export * from "./utils/resolve-page"
export * from "./utils/seller-attributes"
export * from "./workflows/sections"
