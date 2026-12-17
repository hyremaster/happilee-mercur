import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { AttributeSource, type AttributeLibraryEntry } from "@mercurjs/types"

import sellerAttributeLink from "../../../links/seller-attribute-link"
import { sellerProductIds } from "./product-overview"

type AttributeRow = {
  id: string
  name: string
  handle: string
  ui_component: string
  is_required: boolean | null
  is_filterable: boolean | null
  source: string
  metadata?: Record<string, unknown> | null
  possible_values?: { id: string; value: string; rank: number | null }[] | null
  product_categories?: { id: string; name: string | null }[] | null
}

export async function sellerAttributeIds(container: MedusaContainer, sellerId: string): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: sellerAttributeLink.entryPoint, fields: ["attribute_id"], filters: { seller_id: sellerId } })
  return (data as { attribute_id: string }[]).map((r) => r.attribute_id)
}

/** Attributes this store works with: the marketplace's, and its own, with how many of its products use each. */
export async function buildAttributeLibrary(container: MedusaContainer, sellerId: string): Promise<AttributeLibraryEntry[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const fields = ["id", "name", "handle", "ui_component", "is_required", "is_filterable", "source", "metadata", "possible_values.id", "possible_values.value", "possible_values.rank", "product_categories.id", "product_categories.name"]
  const ownIds = await sellerAttributeIds(container, sellerId)
  const [{ data: adminRows }, { data: ownRows }, productIds] = await Promise.all([
    query.graph({ entity: "attribute", fields, filters: { source: AttributeSource.ADMIN } }),
    ownIds.length ? query.graph({ entity: "attribute", fields, filters: { id: ownIds } }) : Promise.resolve({ data: [] as unknown[] }),
    sellerProductIds(container, sellerId),
  ])
  const { data: products } = productIds.length
    ? await query.graph({ entity: "product", fields: ["id", "categories.id", "attribute_values.value", "attribute_values.attribute.id"], filters: { id: productIds } })
    : { data: [] as unknown[] }
  const rows = products as { id: string; categories?: { id: string }[] | null; attribute_values?: { value: string | null; attribute?: { id: string } | null }[] | null }[]

  return ([...(adminRows as AttributeRow[]), ...(ownRows as AttributeRow[])])
    // Store attributes made one product at a time have no categories; they belong on that product, not here.
    .filter((a) => a.source === AttributeSource.ADMIN || (a.product_categories ?? []).length > 0 || a.metadata?.library === true)
    .map((a): AttributeLibraryEntry => {
      const cats = new Set((a.product_categories ?? []).map((c) => c.id))
      const inCats = rows.filter((p) => (p.categories ?? []).some((c) => cats.has(c.id)))
      const used = inCats.filter((p) => (p.attribute_values ?? []).some((v) => v.attribute?.id === a.id && (v.value ?? "").trim() !== ""))
      return {
        id: a.id,
        name: a.name,
        handle: a.handle,
        ui_component: a.ui_component,
        is_required: !!a.is_required,
        is_filterable: !!a.is_filterable,
        source: a.source === AttributeSource.ADMIN ? "marketplace" : "store",
        values: [...(a.possible_values ?? [])].sort((x, y) => (x.rank ?? 0) - (y.rank ?? 0)).map((v) => ({ id: v.id, value: v.value })),
        categories: (a.product_categories ?? []).map((c) => ({ id: c.id, name: c.name ?? "" })),
        in_categories: inCats.length,
        used_by: used.length,
      }
    })
    .sort((x, y) => (x.source === y.source ? x.name.localeCompare(y.name) : x.source === "marketplace" ? -1 : 1))
}

export function vendorAttributeHandle(sellerId: string, name: string): string {
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
  return `vendor_${sellerId.slice(-8)}_${slug}`
}
