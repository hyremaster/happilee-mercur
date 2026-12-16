import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const DEFAULT_VARIANT_TITLES = new Set(["default", "default variant"])

export function isDefaultVariantTitle(title?: string | null): boolean {
  const normalized = title?.trim().toLowerCase() ?? ""
  return normalized === "" || DEFAULT_VARIANT_TITLES.has(normalized)
}

/**
 * Replaces stock Medusa's generic "Default variant" with the product title on
 * single-variant products so variants and inventory items stay readable.
 */
export function resolveVariantTitleForCreate(
  productTitle: string,
  variantTitle: string | null | undefined,
  totalVariants: number
): string {
  const cleanProduct = productTitle.trim()
  const cleanVariant = variantTitle?.trim() ?? ""
  if (totalVariants === 1 && isDefaultVariantTitle(cleanVariant)) {
    return cleanProduct || cleanVariant || "Default variant"
  }
  return cleanVariant || cleanProduct || "Default variant"
}

/**
 * Formats an inventory item title from its product + variant titles:
 * - Single/default variant (or variant title == product title): "<Product>"
 * - Distinct variant (e.g. "500mg", "S"): "<Product> — <Variant>"
 */
export function formatInventoryItemTitle(
  productTitle: string,
  variantTitle?: string | null
): string {
  const p = productTitle.trim()
  const v = variantTitle?.trim() ?? ""
  if (!p) {
    return v
  }
  if (!v || isDefaultVariantTitle(v) || v.toLowerCase() === p.toLowerCase()) {
    return p
  }
  const lowerP = p.toLowerCase()
  const lowerV = v.toLowerCase()
  if (
    lowerV.startsWith(`${lowerP} —`) ||
    lowerV.startsWith(`${lowerP} -`) ||
    lowerV.startsWith(`${lowerP} ·`)
  ) {
    return v
  }
  return `${p} — ${v}`
}

/**
 * Returns true if an inventory item's current title still matches an auto-named
 * value (so renaming the product/variant won't clobber a manually customized title).
 */
export function shouldAutoRenameInventoryItem(
  currentInventoryTitle: string | null | undefined,
  previousProductTitle: string,
  previousVariantTitle?: string | null
): boolean {
  const current = currentInventoryTitle?.trim() ?? ""
  if (!current || isDefaultVariantTitle(current)) {
    return true
  }
  const lowerCurrent = current.toLowerCase()
  const candidates = new Set<string>()
  const cleanProduct = previousProductTitle.trim()
  const cleanVariant = previousVariantTitle?.trim() ?? ""
  if (cleanProduct) {
    candidates.add(cleanProduct.toLowerCase())
  }
  if (cleanVariant) {
    candidates.add(cleanVariant.toLowerCase())
  }
  if (cleanProduct && cleanVariant) {
    candidates.add(
      formatInventoryItemTitle(cleanProduct, cleanVariant).toLowerCase()
    )
  }
  return candidates.has(lowerCurrent)
}

type VariantInventoryRef = {
  inventory_item_id?: string | null
  inventory?: { id?: string | null; title?: string | null } | null
}

/**
 * After Medusa creates variants and auto-provisions inventory items, updates
 * auto-created inventory item titles to "<Product>" (single/default variant)
 * or "<Product> — <Variant>" (multi-variant).
 */
export async function syncCreatedVariantInventoryTitles(
  container: MedusaContainer,
  variantIds: string[]
): Promise<void> {
  if (!variantIds.length) {
    return
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY) as {
    graph: (args: Record<string, unknown>) => Promise<{ data: any[] }>
  }
  const inventoryService = container.resolve(Modules.INVENTORY) as {
    updateInventoryItems: (
      updates: Array<{ id: string; title: string }>
    ) => Promise<unknown>
  }

  const { data: variants } = await query.graph({
    entity: "variant",
    fields: [
      "id",
      "title",
      "product.id",
      "product.title",
      "inventory_items.inventory_item_id",
      "inventory_items.inventory.id",
      "inventory_items.inventory.title",
    ],
    filters: { id: variantIds },
  })

  const updatesById = new Map<string, string>()

  for (const variant of variants ?? []) {
    const productTitle =
      typeof variant?.product?.title === "string"
        ? variant.product.title.trim()
        : ""
    if (!productTitle) {
      continue
    }

    const desiredTitle = formatInventoryItemTitle(productTitle, variant.title)
    if (!desiredTitle) {
      continue
    }

    for (const link of (variant.inventory_items ?? []) as VariantInventoryRef[]) {
      const invId = link?.inventory?.id ?? link?.inventory_item_id
      const currentTitle = link?.inventory?.title ?? null
      if (!invId) {
        continue
      }
      if (currentTitle?.trim() === desiredTitle) {
        continue
      }
      // Only update auto-created inventory items (whose title is empty, default,
      // or equal to the raw variant title Medusa copied over).
      if (
        shouldAutoRenameInventoryItem(currentTitle, productTitle, variant.title)
      ) {
        updatesById.set(invId, desiredTitle)
      }
    }
  }

  if (updatesById.size > 0) {
    await inventoryService.updateInventoryItems(
      Array.from(updatesById.entries()).map(([id, title]) => ({ id, title }))
    )
  }
}

export type ProductRenameSnapshot = {
  title: string
  variants: Array<{
    id: string
    title?: string | null
    inventory_items?: VariantInventoryRef[]
  }>
}

/**
 * Captures the product's current title + variants/inventory titles before an
 * update so `syncProductRenameTitles` can safely rename only auto-named items.
 */
export async function captureProductRenameSnapshot(
  container: MedusaContainer,
  productId: string
): Promise<ProductRenameSnapshot | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY) as {
    graph: (args: Record<string, unknown>) => Promise<{ data: any[] }>
  }

  const { data } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "variants.id",
      "variants.title",
      "variants.inventory_items.inventory_item_id",
      "variants.inventory_items.inventory.id",
      "variants.inventory_items.inventory.title",
    ],
    filters: { id: productId },
  })

  const product = data?.[0]
  if (!product || typeof product.title !== "string") {
    return null
  }

  return {
    title: product.title,
    variants: Array.isArray(product.variants) ? product.variants : [],
  }
}

/**
 * Keeps default variant + auto-named inventory item titles in sync when a
 * product is renamed. Leaves manually customized variant/inventory titles intact.
 */
export async function syncProductRenameTitles(
  container: MedusaContainer,
  snapshot: ProductRenameSnapshot,
  nextTitleRaw: string
): Promise<void> {
  const previousTitle = snapshot.title.trim()
  const nextTitle = nextTitleRaw.trim()
  if (!nextTitle || previousTitle === nextTitle || !snapshot.variants.length) {
    return
  }

  const productService = container.resolve(Modules.PRODUCT) as {
    updateProductVariants: (
      id: string,
      data: { title: string }
    ) => Promise<unknown>
  }
  const inventoryService = container.resolve(Modules.INVENTORY) as {
    updateInventoryItems: (
      updates: Array<{ id: string; title: string }>
    ) => Promise<unknown>
  }

  const isSingleVariant = snapshot.variants.length === 1
  const inventoryUpdates = new Map<string, string>()

  for (const variant of snapshot.variants) {
    const prevVariantTitle = variant.title?.trim() ?? ""
    let nextVariantTitle = prevVariantTitle

    if (
      isSingleVariant &&
      (isDefaultVariantTitle(prevVariantTitle) ||
        prevVariantTitle.toLowerCase() === previousTitle.toLowerCase())
    ) {
      nextVariantTitle = nextTitle
      if (prevVariantTitle !== nextTitle) {
        await productService.updateProductVariants(variant.id, {
          title: nextTitle,
        })
      }
    }

    const desiredInventoryTitle = formatInventoryItemTitle(
      nextTitle,
      nextVariantTitle
    )

    for (const link of variant.inventory_items ?? []) {
      const invId = link?.inventory?.id ?? link?.inventory_item_id
      const currentInvTitle = link?.inventory?.title ?? null
      if (!invId || currentInvTitle?.trim() === desiredInventoryTitle) {
        continue
      }
      if (
        shouldAutoRenameInventoryItem(
          currentInvTitle,
          previousTitle,
          prevVariantTitle
        )
      ) {
        inventoryUpdates.set(invId, desiredInventoryTitle)
      }
    }
  }

  if (inventoryUpdates.size > 0) {
    await inventoryService.updateInventoryItems(
      Array.from(inventoryUpdates.entries()).map(([id, title]) => ({
        id,
        title,
      }))
    )
  }
}

export type VariantRenameSnapshot = {
  productTitle: string
  variantTitle: string
  inventoryItems: VariantInventoryRef[]
}

export async function captureVariantRenameSnapshot(
  container: MedusaContainer,
  variantId: string
): Promise<VariantRenameSnapshot | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY) as {
    graph: (args: Record<string, unknown>) => Promise<{ data: any[] }>
  }

  const { data } = await query.graph({
    entity: "variant",
    fields: [
      "id",
      "title",
      "product.title",
      "inventory_items.inventory_item_id",
      "inventory_items.inventory.id",
      "inventory_items.inventory.title",
    ],
    filters: { id: variantId },
  })

  const variant = data?.[0]
  const productTitle =
    typeof variant?.product?.title === "string"
      ? variant.product.title.trim()
      : ""
  if (!variant || !productTitle) {
    return null
  }

  return {
    productTitle,
    variantTitle: typeof variant.title === "string" ? variant.title : "",
    inventoryItems: Array.isArray(variant.inventory_items)
      ? variant.inventory_items
      : [],
  }
}

export async function syncVariantRenameInventoryTitle(
  container: MedusaContainer,
  snapshot: VariantRenameSnapshot,
  nextVariantTitleRaw: string
): Promise<void> {
  const nextVariantTitle = nextVariantTitleRaw.trim()
  if (!nextVariantTitle || nextVariantTitle === snapshot.variantTitle.trim()) {
    return
  }

  const desiredInventoryTitle = formatInventoryItemTitle(
    snapshot.productTitle,
    nextVariantTitle
  )

  const updates: Array<{ id: string; title: string }> = []
  for (const link of snapshot.inventoryItems) {
    const invId = link?.inventory?.id ?? link?.inventory_item_id
    const currentInvTitle = link?.inventory?.title ?? null
    if (!invId || currentInvTitle?.trim() === desiredInventoryTitle) {
      continue
    }
    if (
      shouldAutoRenameInventoryItem(
        currentInvTitle,
        snapshot.productTitle,
        snapshot.variantTitle
      )
    ) {
      updates.push({ id: invId, title: desiredInventoryTitle })
    }
  }

  if (updates.length > 0) {
    const inventoryService = container.resolve(Modules.INVENTORY) as {
      updateInventoryItems: (
        updates: Array<{ id: string; title: string }>
      ) => Promise<unknown>
    }
    await inventoryService.updateInventoryItems(updates)
  }
}
