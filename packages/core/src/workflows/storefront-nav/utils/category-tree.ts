import type { IProductModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils"

import { toPublicCategoryHandle } from "../../marketplace-profile/utils/store-category-handles"

export type SellerCategoryNode = {
  id: string
  name: string
  handle: string
  rank: number | null
  parent_category_id: string | null
  is_active: boolean
  is_internal: boolean
  metadata?: Record<string, unknown> | null
}

/**
 * Loads all active, non-internal product categories belonging to a seller via
 * the `product_category_seller` link.
 */
export async function listSellerActiveCategories(
  container: MedusaContainer,
  sellerId: string
): Promise<SellerCategoryNode[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const { data: links } = await query.graph({
    entity: "product_category_seller",
    fields: ["product_category_id"],
    filters: { seller_id: sellerId },
  })

  const categoryIds = (links as { product_category_id: string }[]).map(
    (l) => l.product_category_id
  )
  if (!categoryIds.length) {
    return []
  }

  const { data: categories } = await query.graph({
    entity: "product_category",
    fields: [
      "id",
      "name",
      "handle",
      "rank",
      "parent_category_id",
      "is_active",
      "is_internal",
      "metadata",
    ],
    filters: {
      id: categoryIds,
      is_active: true,
      is_internal: false,
    },
  })

  return (categories as SellerCategoryNode[])
    .map((cat) => ({
      ...cat,
      handle: toPublicCategoryHandle(sellerId, cat.handle),
    }))
    .sort((a, b) => {
      const rankDiff = (a.rank ?? 0) - (b.rank ?? 0)
      return rankDiff !== 0 ? rankDiff : a.name.localeCompare(b.name)
    })
}

/**
 * Given a set of seed category IDs and a seller's category list, returns the
 * union of the seed IDs and all their active descendant category IDs.
 */
export function expandCategoryDescendantsFromList(
  seedIds: string[],
  categories: Pick<SellerCategoryNode, "id" | "parent_category_id">[]
): string[] {
  const childrenByParent = new Map<string, string[]>()
  for (const cat of categories) {
    if (cat.parent_category_id) {
      const list = childrenByParent.get(cat.parent_category_id) ?? []
      list.push(cat.id)
      childrenByParent.set(cat.parent_category_id, list)
    }
  }

  const visited = new Set<string>(seedIds)
  const queue = [...seedIds]
  while (queue.length > 0) {
    const current = queue.shift()!
    const children = childrenByParent.get(current) ?? []
    for (const childId of children) {
      if (!visited.has(childId)) {
        visited.add(childId)
        queue.push(childId)
      }
    }
  }
  return Array.from(visited)
}

export async function expandSellerCategoryIds(
  container: MedusaContainer,
  sellerId: string,
  seedIds: string[]
): Promise<string[]> {
  if (!seedIds.length) {
    return []
  }
  const categories = await listSellerActiveCategories(container, sellerId)
  return expandCategoryDescendantsFromList(seedIds, categories)
}

/**
 * The seller's top-level categories with no published product in them or in
 * any of their sub-categories: the storefront would show these as empty pages.
 */
export async function listEmptyTopCategoryIds(
  container: MedusaContainer,
  sellerId: string
): Promise<string[]> {
  const categories = await listSellerActiveCategories(container, sellerId)
  const byId = new Set(categories.map((c) => c.id))
  const tops = categories.filter(
    (c) => !c.parent_category_id || !byId.has(c.parent_category_id)
  )
  if (!tops.length) {
    return []
  }

  const productModule = container.resolve<IProductModuleService>(Modules.PRODUCT)
  const empty = await Promise.all(
    tops.map(async (top) => {
      const ids = expandCategoryDescendantsFromList([top.id], categories)
      const [, count] = await productModule.listAndCountProducts(
        { status: ProductStatus.PUBLISHED, categories: { id: ids } },
        { take: 1, select: ["id"] }
      )
      return count === 0 ? top.id : null
    })
  )
  return empty.filter((id): id is string => id !== null)
}
