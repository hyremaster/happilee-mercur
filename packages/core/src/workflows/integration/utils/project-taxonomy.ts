import { updateProductsWorkflow } from "@medusajs/core-flows"
import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { AttributeSource, MercurModules } from "@mercurjs/types"

import { ATTRIBUTE_MODULE, AttributeModuleService } from "../../../modules/attribute"
import { BrandModuleService, slugifyHandle } from "../../../modules/brand"
import type IntegrationModuleService from "../../../modules/integration/service"
import { toSyncRunLogMessage } from "../../../modules/integration/utils/integration-error"
import {
  MANUFACTURER_FIELD,
  SyncedAttribute,
  TaxonomyItem,
} from "../../../modules/integration/utils/taxonomy-staging"
import { findOrCreateVendorAttribute } from "../../product-attribute/utils/find-or-create-vendor-attribute"
import { invalidateSellerNavigationCache } from "../../storefront-nav/utils/nav-cache"

type Scope = { seller_id: string; provider_id: string }

export type TaxonomyCounts = { taxonomy_updated: number; taxonomy_failed: number }

/** Shared by every page of a run, so each attribute, value, and brand is looked up once. */
export type TaxonomyContext = {
  rules: Map<string, string[]>
  attributeIds: Map<string, string>
  valueIds: Map<string, string>
  brandIds: Map<string, string>
}

const ruleKey = (field: string, value: string) => `${field}\u0000${value}`
const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join("\u0000") === [...b].sort().join("\u0000")
const attributeKey = (a: { name: string; value: string }) => `${a.name}\u0000${a.value}`

/** The store's category rules whose category still exists. */
export async function loadTaxonomyContext(
  container: MedusaContainer,
  service: IntegrationModuleService,
  scope: Scope
): Promise<TaxonomyContext> {
  const rules = await service.listIntegrationCategoryRules(scope, { take: null })
  const categoryIds = [...new Set(rules.map((rule) => rule.category_id))]
  const existing = categoryIds.length
    ? await container.resolve(Modules.PRODUCT).listProductCategories({ id: categoryIds }, { take: null })
    : []
  const valid = new Set(existing.map((category) => category.id))

  const byValue = new Map<string, string[]>()
  for (const rule of rules) {
    if (valid.has(rule.category_id)) {
      byValue.set(ruleKey(rule.source_field, rule.source_value), [
        ...(byValue.get(ruleKey(rule.source_field, rule.source_value)) ?? []),
        rule.category_id,
      ])
    }
  }
  const brandIds = new Map<string, string>()
  try {
    const brandService = container.resolve<BrandModuleService>(MercurModules.BRAND)
    const existingBrands = await brandService.listBrands(
      { seller_id: scope.seller_id },
      { take: null }
    )
    for (const brand of existingBrands) {
      brandIds.set(brand.handle.toLowerCase(), brand.id)
    }
  } catch {
    // Brand module not registered in minimal test containers.
  }

  return { rules: byValue, attributeIds: new Map(), valueIds: new Map(), brandIds }
}

async function resolveBrandId(
  container: MedusaContainer,
  scope: Scope,
  context: TaxonomyContext,
  brandName: string,
  handle: string
): Promise<string | null> {
  const cached = context.brandIds.get(handle)
  if (cached) {
    return cached
  }
  let brandService: BrandModuleService
  try {
    brandService = container.resolve<BrandModuleService>(MercurModules.BRAND)
  } catch {
    return null
  }
  const existing = await brandService.findBySellerAndHandle(scope.seller_id, handle)
  if (existing) {
    context.brandIds.set(handle, existing.id)
    return existing.id
  }
  const created = await brandService.createBrands({
    seller_id: scope.seller_id,
    name: brandName,
    handle,
    is_active: true,
    is_featured: false,
    rank: 0,
  })
  context.brandIds.set(handle, created.id)
  return created.id
}

function categoriesFor(context: TaxonomyContext, item: TaxonomyItem): string[] {
  const ids = new Set<string>()
  for (const [key, categoryIds] of context.rules) {
    const [field, value] = key.split("\u0000")
    const actual = field === MANUFACTURER_FIELD ? item.manufacturer : item.attributes?.[field]
    if (typeof actual === "string" && actual.trim() === value) {
      categoryIds.forEach((id) => ids.add(id))
    }
  }
  return [...ids].sort()
}

async function resolveValueId(
  container: MedusaContainer,
  scope: Scope,
  context: TaxonomyContext,
  attribute: { name: string; value: string }
): Promise<string> {
  let attributeId = context.attributeIds.get(attribute.name)
  if (!attributeId) {
    attributeId = (
      await findOrCreateVendorAttribute(container, { sellerId: scope.seller_id, name: attribute.name })
    ).id
    context.attributeIds.set(attribute.name, attributeId)
  }

  const cacheKey = `${attributeId}\u0000${attribute.value}`
  const cached = context.valueIds.get(cacheKey)
  if (cached) {
    return cached
  }
  const service = container.resolve<AttributeModuleService>(ATTRIBUTE_MODULE)
  const [existing] = await service.listAttributeValues({
    attribute_id: attributeId,
    value: attribute.value,
  })
  let valueId = existing?.id
  if (!valueId) {
    const created = await service.createAttributeValues({
      value: attribute.value,
      attribute_id: attributeId,
      source: AttributeSource.VENDOR,
      rank: 0,
    })
    valueId = created.id
    await container.resolve(ContainerRegistrationKeys.LINK).create({
      [MercurModules.SELLER]: { seller_id: scope.seller_id },
      [ATTRIBUTE_MODULE]: { attribute_value_id: valueId },
    })
  }
  context.valueIds.set(cacheKey, valueId)
  return valueId
}

/**
 * Applies provider attributes and category rules to one page of products.
 * Reads staged data only and writes only what changed. Provider attributes are
 * replaced as a set; ones the vendor added are left alone. Categories belong to
 * the store once edited: they follow the rules only while they still match what
 * the sync last set. A failing item is retried on the next run.
 */
export async function projectTaxonomyPage(
  container: MedusaContainer,
  service: IntegrationModuleService,
  scope: Scope,
  context: TaxonomyContext,
  items: TaxonomyItem[]
): Promise<TaxonomyCounts> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const counts: TaxonomyCounts = { taxonomy_updated: 0, taxonomy_failed: 0 }

  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "categories.id", "brand.id"],
    filters: { id: items.map((item) => item.product_id) },
  })
  const categoriesByProduct = new Map<string, string[]>()
  const brandByProduct = new Map<string, string | null>()
  for (const product of products as unknown as {
    id: string
    categories?: { id: string }[]
    brand?: { id?: string } | null
  }[]) {
    categoriesByProduct.set(
      product.id,
      (product.categories ?? []).map((category) => category.id)
    )
    brandByProduct.set(product.id, product.brand?.id ?? null)
  }

  let navCacheDirty = false

  for (const item of items) {
    const current = categoriesByProduct.get(item.product_id)
    if (!current) {
      continue
    }
    try {
      const desired = [
        ...new Map(
          service
            .getProductAttributes(scope.provider_id, item)
            .map((attribute) => [attributeKey(attribute), attribute])
        ).values(),
      ]
      const synced = item.synced_attributes ?? []
      const syncedKeys = new Set(synced.map(attributeKey))
      const desiredKeys = new Set(desired.map(attributeKey))
      const toAdd = desired.filter((attribute) => !syncedKeys.has(attributeKey(attribute)))
      const toRemove = synced.filter((attribute) => !desiredKeys.has(attributeKey(attribute)))

      const syncedCategories = item.synced_category_ids ?? []
      const followsRules = sameSet(current, syncedCategories)
      const desiredCategories = categoriesFor(context, item)
      const categoriesChanged = followsRules && !sameSet(desiredCategories, syncedCategories)

      const brandAttr = desired.find(
        (attribute) => attribute.name.trim().toLowerCase() === "brand"
      )
      const brandName = brandAttr?.value?.trim() ?? ""
      const brandHandle = brandName ? slugifyHandle(brandName) : ""
      const brandNeedsLink = Boolean(
        brandHandle && !brandByProduct.get(item.product_id)
      )

      if (!toAdd.length && !toRemove.length && !categoriesChanged && !brandNeedsLink) {
        continue
      }

      const added: SyncedAttribute[] = []
      for (const attribute of toAdd) {
        added.push({ ...attribute, value_id: await resolveValueId(container, scope, context, attribute) })
      }
      if (added.length) {
        await link.create(
          added.map((attribute) => ({
            [Modules.PRODUCT]: { product_id: item.product_id },
            [ATTRIBUTE_MODULE]: { attribute_value_id: attribute.value_id },
          }))
        )
      }
      if (toRemove.length) {
        await link.dismiss(
          toRemove.map((attribute) => ({
            [Modules.PRODUCT]: { product_id: item.product_id },
            [ATTRIBUTE_MODULE]: { attribute_value_id: attribute.value_id },
          }))
        )
      }
      if (categoriesChanged) {
        await updateProductsWorkflow(container).run({
          input: { products: [{ id: item.product_id, category_ids: desiredCategories }] },
        })
      }
      if (brandNeedsLink) {
        const brandId = await resolveBrandId(
          container,
          scope,
          context,
          brandName,
          brandHandle
        )
        if (brandId) {
          await link.create({
            [Modules.PRODUCT]: { product_id: item.product_id },
            [MercurModules.BRAND]: { brand_id: brandId },
          })
          brandByProduct.set(item.product_id, brandId)
          navCacheDirty = true
        }
      }

      if (toAdd.length || toRemove.length || categoriesChanged) {
        await service.recordTaxonomy(scope, [
          {
            external_id: item.external_id,
            synced_attributes: [
              ...synced.filter((attribute) => desiredKeys.has(attributeKey(attribute))),
              ...added,
            ],
            synced_category_ids: followsRules ? desiredCategories : item.synced_category_ids,
          },
        ])
      }
      counts.taxonomy_updated++
    } catch (e) {
      counts.taxonomy_failed++
      logger.error(
        `Attribute and category sync failed for item ${item.external_id} of store ${scope.seller_id} / ${scope.provider_id}: ${toSyncRunLogMessage(e)}`
      )
    }
  }
  if (navCacheDirty) {
    invalidateSellerNavigationCache(scope.seller_id)
  }
  return counts
}
