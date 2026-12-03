import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { resolveSaleRules } from "./sale-rules"

type CartRow = {
  items?: ({ id: string; variant_id?: string | null; quantity: number | string } | null)[]
}

type VariantRow = {
  id: string
  product?: { id: string; title?: string | null; metadata?: Record<string, unknown> | null } | null
}

export type SaleRuleChange =
  | { kind: "add"; variant_id: string; quantity: number }
  | { kind: "set"; line_item_id: string; quantity: number }

type Line = { id?: string; variant_id: string; quantity: number }

const maxMessage = (title: string, max: number) => `You can order up to ${max} of "${title}".`
const minMessage = (title: string, min: number) => `Order at least ${min} of "${title}".`

/**
 * Checks product quantity limits (FR-CART-004) against the cart's lines.
 * Units of all variants of a product count together.
 *
 * `changed`: the products whose quantity went up or down, with the direction.
 * Without it every product is checked (cart completion). A product already over
 * its maximum may still be lowered, so the maximum only refuses an increase.
 */
async function assertLines(
  container: MedusaContainer,
  lines: Line[],
  changed?: Map<string, "up" | "down">
): Promise<void> {
  const variantIds = [...new Set(lines.map((line) => line.variant_id))]
  if (!variantIds.length) {
    return
  }
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "variant",
    fields: ["id", "product.id", "product.title", "product.metadata"],
    filters: { id: variantIds },
  })
  const productOf = new Map((data as unknown as VariantRow[]).map((v) => [v.id, v.product ?? null]))

  const totals = new Map<string, { title: string; metadata: Record<string, unknown> | null; units: number }>()
  for (const line of lines) {
    const product = productOf.get(line.variant_id)
    if (!product) {
      continue
    }
    const entry = totals.get(product.id) ?? {
      title: product.title ?? "",
      metadata: product.metadata ?? null,
      units: 0,
    }
    entry.units += line.quantity
    totals.set(product.id, entry)
  }

  const problems: string[] = []
  for (const [productId, { title, metadata, units }] of totals) {
    const direction = changed ? changed.get(productId) : "up"
    if (!direction || units <= 0) {
      continue
    }
    const { min_order_qty: min, max_order_qty: max } = resolveSaleRules(metadata).effective
    if (max !== null && units > max && (direction === "up" || !changed)) {
      problems.push(maxMessage(title, max))
    } else if (min !== null && units < min) {
      problems.push(minMessage(title, min))
    }
  }

  if (problems.length) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, problems.join(" "))
  }
}

const loadLines = async (container: MedusaContainer, cartId: string): Promise<Line[]> => {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart",
    fields: ["items.id", "items.variant_id", "items.quantity"],
    filters: { id: cartId },
  })
  return ((data[0] as CartRow | undefined)?.items ?? [])
    .filter((item): item is { id: string; variant_id: string; quantity: number | string } => !!item?.variant_id)
    .map((item) => ({ id: item.id, variant_id: item.variant_id, quantity: Number(item.quantity) }))
}

/** Items a new cart is created with. */
export async function assertSaleRulesForNewCart(
  container: MedusaContainer,
  items: { variant_id: string; quantity: number }[]
): Promise<void> {
  await assertLines(container, items)
}

/** A cart's lines after adding items or setting a line's quantity. */
export async function assertSaleRulesForCartChange(
  container: MedusaContainer,
  cartId: string,
  changes: SaleRuleChange[]
): Promise<void> {
  if (!changes.length) {
    return
  }
  const lines = await loadLines(container, cartId)
  const touched: { variant_id: string; direction: "up" | "down" }[] = []
  for (const change of changes) {
    if (change.kind === "add") {
      lines.push({ variant_id: change.variant_id, quantity: change.quantity })
      touched.push({ variant_id: change.variant_id, direction: "up" })
      continue
    }
    const line = lines.find((l) => l.id === change.line_item_id)
    if (!line || change.quantity === line.quantity) {
      continue
    }
    touched.push({ variant_id: line.variant_id, direction: change.quantity > line.quantity ? "up" : "down" })
    line.quantity = change.quantity
  }
  if (!touched.length) {
    return
  }

  // Directions are per variant here; assertLines works per product.
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "variant",
    fields: ["id", "product_id"],
    filters: { id: [...new Set(touched.map((t) => t.variant_id))] },
  })
  const productIdOf = new Map((data as { id: string; product_id: string }[]).map((v) => [v.id, v.product_id]))
  const changed = new Map<string, "up" | "down">()
  for (const { variant_id, direction } of touched) {
    const productId = productIdOf.get(variant_id)
    if (productId && changed.get(productId) !== "up") {
      changed.set(productId, direction)
    }
  }
  await assertLines(container, lines, changed)
}

/** Every product in the cart, for completion: limits may have changed since items were added. */
export async function assertSaleRulesForCart(container: MedusaContainer, cartId: string): Promise<void> {
  await assertLines(container, await loadLines(container, cartId))
}
