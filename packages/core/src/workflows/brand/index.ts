import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  StepResponse,
  WorkflowResponse,
  createStep,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"
import { BrandDTO, CreateBrandDTO, MercurModules } from "@mercurjs/types"

import {
  BrandModuleService,
  normalizeAndValidateBrandHandle,
} from "../../modules/brand"
import { invalidateSellerNavigationCache } from "../storefront-nav/utils/nav-cache"

export type CreateBrandWorkflowInput = CreateBrandDTO

export type UpdateBrandWorkflowInput = {
  seller_id: string
  id: string
  name?: string
  handle?: string
  logo_url?: string | null
  description?: string | null
  is_featured?: boolean
  rank?: number
  is_active?: boolean
  metadata?: Record<string, unknown> | null
}

export type DeleteBrandWorkflowInput = {
  seller_id: string
  id: string
}

export type AssignProductsToBrandWorkflowInput = {
  seller_id: string
  brand_id: string
  add?: string[]
  remove?: string[]
}

const createBrandStep = createStep(
  "create-brand",
  async (input: CreateBrandWorkflowInput, { container }) => {
    const brandService = container.resolve<BrandModuleService>(
      MercurModules.BRAND
    )

    const name = input.name.trim()
    if (!name) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Brand name is required."
      )
    }
    const handle = normalizeAndValidateBrandHandle(input.handle, name)

    const existing = await brandService.findBySellerAndHandle(
      input.seller_id,
      handle
    )
    if (existing) {
      throw new MedusaError(
        MedusaError.Types.DUPLICATE_ERROR,
        `A brand with handle '${handle}' already exists for this store.`
      )
    }

    const created = await brandService.createBrands({
      seller_id: input.seller_id,
      name,
      handle,
      logo_url: input.logo_url ?? null,
      description: input.description ?? null,
      is_featured: input.is_featured ?? false,
      rank: input.rank ?? 0,
      is_active: input.is_active ?? true,
      metadata: input.metadata ?? null,
    })

    invalidateSellerNavigationCache(input.seller_id)

    return new StepResponse(created as unknown as BrandDTO, {
      id: created.id,
      seller_id: input.seller_id,
    })
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const brandService = container.resolve<BrandModuleService>(
      MercurModules.BRAND
    )
    await brandService.deleteBrands(compensation.id)
    invalidateSellerNavigationCache(compensation.seller_id)
  }
)

export const createBrandWorkflow = createWorkflow(
  "create-brand",
  (input: CreateBrandWorkflowInput) => {
    const brand = createBrandStep(input)
    return new WorkflowResponse(brand)
  }
)

const updateBrandStep = createStep(
  "update-brand",
  async (input: UpdateBrandWorkflowInput, { container }) => {
    const brandService = container.resolve<BrandModuleService>(
      MercurModules.BRAND
    )

    const [existing] = await brandService.listBrands(
      { id: input.id, seller_id: input.seller_id },
      { take: 1 }
    )
    if (!existing) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Brand with id '${input.id}' was not found.`
      )
    }

    const patch: Record<string, unknown> = { id: existing.id }

    if (input.name !== undefined) {
      const trimmed = input.name.trim()
      if (!trimmed) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Brand name cannot be empty."
        )
      }
      patch.name = trimmed
    }

    if (input.handle !== undefined) {
      const normalized = normalizeAndValidateBrandHandle(
        input.handle,
        (patch.name as string | undefined) ?? existing.name
      )
      if (normalized !== existing.handle) {
        const collision = await brandService.findBySellerAndHandle(
          input.seller_id,
          normalized
        )
        if (collision && collision.id !== existing.id) {
          throw new MedusaError(
            MedusaError.Types.DUPLICATE_ERROR,
            `A brand with handle '${normalized}' already exists for this store.`
          )
        }
      }
      patch.handle = normalized
    }

    if (input.logo_url !== undefined) patch.logo_url = input.logo_url
    if (input.description !== undefined) patch.description = input.description
    if (input.is_featured !== undefined) patch.is_featured = input.is_featured
    if (input.rank !== undefined) patch.rank = input.rank
    if (input.is_active !== undefined) patch.is_active = input.is_active
    if (input.metadata !== undefined) patch.metadata = input.metadata

    const updated = await brandService.updateBrands(patch)
    invalidateSellerNavigationCache(input.seller_id)

    return new StepResponse(updated as unknown as BrandDTO, {
      id: existing.id,
      seller_id: input.seller_id,
      previous: {
        name: existing.name,
        handle: existing.handle,
        logo_url: existing.logo_url,
        description: existing.description,
        is_featured: existing.is_featured,
        rank: existing.rank,
        is_active: existing.is_active,
        metadata: existing.metadata,
      },
    })
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const brandService = container.resolve<BrandModuleService>(
      MercurModules.BRAND
    )
    await brandService.updateBrands({
      id: compensation.id,
      ...compensation.previous,
    })
    invalidateSellerNavigationCache(compensation.seller_id)
  }
)

export const updateBrandWorkflow = createWorkflow(
  "update-brand",
  (input: UpdateBrandWorkflowInput) => {
    const brand = updateBrandStep(input)
    return new WorkflowResponse(brand)
  }
)

const deleteBrandStep = createStep(
  "delete-brand",
  async (input: DeleteBrandWorkflowInput, { container }) => {
    const brandService = container.resolve<BrandModuleService>(
      MercurModules.BRAND
    )
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const link = container.resolve(ContainerRegistrationKeys.LINK)

    const [existing] = await brandService.listBrands(
      { id: input.id, seller_id: input.seller_id },
      { take: 1 }
    )
    if (!existing) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Brand with id '${input.id}' was not found.`
      )
    }

    const { data: linkedRows } = await query.graph({
      entity: "product_brand",
      fields: ["product_id", "brand_id"],
      filters: { brand_id: existing.id },
    })
    const linkedProductIds = (
      linkedRows as { product_id: string; brand_id: string }[]
    ).map((row) => row.product_id)

    if (linkedProductIds.length) {
      await link.dismiss(
        linkedProductIds.map((productId) => ({
          [Modules.PRODUCT]: { product_id: productId },
          [MercurModules.BRAND]: { brand_id: existing.id },
        }))
      )
    }

    await brandService.softDeleteBrands([existing.id])
    invalidateSellerNavigationCache(input.seller_id)

    return new StepResponse(
      { id: existing.id, deleted: true },
      {
        id: existing.id,
        seller_id: input.seller_id,
        linked_product_ids: linkedProductIds,
      }
    )
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const brandService = container.resolve<BrandModuleService>(
      MercurModules.BRAND
    )
    const link = container.resolve(ContainerRegistrationKeys.LINK)

    await brandService.restoreBrands([compensation.id])
    if (compensation.linked_product_ids.length) {
      await link.create(
        compensation.linked_product_ids.map((productId) => ({
          [Modules.PRODUCT]: { product_id: productId },
          [MercurModules.BRAND]: { brand_id: compensation.id },
        }))
      )
    }
    invalidateSellerNavigationCache(compensation.seller_id)
  }
)

export const deleteBrandWorkflow = createWorkflow(
  "delete-brand",
  (input: DeleteBrandWorkflowInput) => {
    const result = deleteBrandStep(input)
    return new WorkflowResponse(result)
  }
)

const assignProductsToBrandStep = createStep(
  "assign-products-to-brand",
  async (input: AssignProductsToBrandWorkflowInput, { container }) => {
    const brandService = container.resolve<BrandModuleService>(
      MercurModules.BRAND
    )
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const link = container.resolve(ContainerRegistrationKeys.LINK)

    const [brand] = await brandService.listBrands(
      { id: input.brand_id, seller_id: input.seller_id },
      { take: 1 }
    )
    if (!brand) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Brand with id '${input.brand_id}' was not found.`
      )
    }

    const toAdd = Array.from(new Set(input.add ?? []))
    const toRemove = Array.from(new Set(input.remove ?? []))
    const allProductIds = Array.from(new Set([...toAdd, ...toRemove]))

    if (!allProductIds.length) {
      return new StepResponse(
        { brand_id: brand.id, added: [], removed: [] },
        null
      )
    }

    // Verify every target product belongs to this seller.
    const { data: sellerLinks } = await query.graph({
      entity: "product_seller",
      fields: ["product_id", "seller_id"],
      filters: { seller_id: input.seller_id, product_id: allProductIds },
    })
    const ownedSet = new Set(
      (sellerLinks as { product_id: string }[]).map((r) => r.product_id)
    )
    const unauthorized = allProductIds.filter((id) => !ownedSet.has(id))
    if (unauthorized.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `One or more products were not found for this store.`
      )
    }

    // Capture existing brand links for all affected products so we enforce
    // 1-brand-per-product and can compensate cleanly on failure.
    const { data: existingLinks } = await query.graph({
      entity: "product_brand",
      fields: ["product_id", "brand_id"],
      filters: { product_id: allProductIds },
    })
    const previousLinks = existingLinks as {
      product_id: string
      brand_id: string
    }[]

    const linksToDismiss: {
      [Modules.PRODUCT]: { product_id: string }
      [MercurModules.BRAND]: { brand_id: string }
    }[] = []
    const linksToCreate: {
      [Modules.PRODUCT]: { product_id: string }
      [MercurModules.BRAND]: { brand_id: string }
    }[] = []

    const addSet = new Set(toAdd)
    const removeSet = new Set(toRemove)

    for (const prev of previousLinks) {
      if (addSet.has(prev.product_id) && prev.brand_id !== brand.id) {
        linksToDismiss.push({
          [Modules.PRODUCT]: { product_id: prev.product_id },
          [MercurModules.BRAND]: { brand_id: prev.brand_id },
        })
      } else if (
        removeSet.has(prev.product_id) &&
        !addSet.has(prev.product_id) &&
        prev.brand_id === brand.id
      ) {
        linksToDismiss.push({
          [Modules.PRODUCT]: { product_id: prev.product_id },
          [MercurModules.BRAND]: { brand_id: prev.brand_id },
        })
      }
    }

    const alreadyLinkedToTarget = new Set(
      previousLinks
        .filter((p) => p.brand_id === brand.id)
        .map((p) => p.product_id)
    )

    for (const productId of toAdd) {
      if (!alreadyLinkedToTarget.has(productId)) {
        linksToCreate.push({
          [Modules.PRODUCT]: { product_id: productId },
          [MercurModules.BRAND]: { brand_id: brand.id },
        })
      }
    }

    if (linksToDismiss.length) {
      await link.dismiss(linksToDismiss)
    }
    if (linksToCreate.length) {
      await link.create(linksToCreate)
    }

    invalidateSellerNavigationCache(input.seller_id)

    return new StepResponse(
      {
        brand_id: brand.id,
        added: linksToCreate.map((l) => l[Modules.PRODUCT].product_id),
        removed: linksToDismiss
          .filter((l) => l[MercurModules.BRAND].brand_id === brand.id)
          .map((l) => l[Modules.PRODUCT].product_id),
      },
      {
        seller_id: input.seller_id,
        dismissed: linksToDismiss,
        created: linksToCreate,
      }
    )
  },
  async (compensation, { container }) => {
    if (!compensation) {
      return
    }
    const link = container.resolve(ContainerRegistrationKeys.LINK)
    if (compensation.created.length) {
      await link.dismiss(compensation.created)
    }
    if (compensation.dismissed.length) {
      await link.create(compensation.dismissed)
    }
    invalidateSellerNavigationCache(compensation.seller_id)
  }
)

export const assignProductsToBrandWorkflow = createWorkflow(
  "assign-products-to-brand",
  (input: AssignProductsToBrandWorkflowInput) => {
    const result = assignProductsToBrandStep(input)
    return new WorkflowResponse(result)
  }
)
