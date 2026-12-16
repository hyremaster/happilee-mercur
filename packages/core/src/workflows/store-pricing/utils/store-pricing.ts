import { batchPriceListPricesWorkflow, updateProductVariantsWorkflow } from "@medusajs/core-flows"
import type { CreatePriceListWorkflowInputDTO, IEventBusModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules, PriceListStatus, PriceListType } from "@medusajs/framework/utils"
import {
  MercurModules,
  SearchEvents,
  type VariantGroupPrice,
  type VendorVariantPricing,
} from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"
import type { StorePricingModuleService } from "../../../modules/store-pricing"
import { createSellerPriceListsWorkflow } from "../../price-list/workflows/create-seller-price-lists"
import { discountPct, effectivePrice, isRunning, offerToStore, type PricingChange } from "./pricing-math"

const GROUP_RULE = "customer.groups.id"

/** The seller's currency; every price this store keeps is in it. */
export async function sellerCurrency(container: MedusaContainer, sellerId: string): Promise<string> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "seller", fields: ["currency_code"], filters: { id: sellerId } })
  const code = (data[0] as { currency_code?: string | null } | undefined)?.currency_code
  if (!code) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "This store has no currency set.")
  }
  return code.toLowerCase()
}

const pricingModule = (container: MedusaContainer) => container.resolve(Modules.PRICING)
const storePricing = (container: MedusaContainer) =>
  container.resolve<StorePricingModuleService>(MercurModules.STORE_PRICING)
const integration = (container: MedusaContainer) =>
  container.resolve<IntegrationModuleService>(MercurModules.INTEGRATION)

/** The store's hidden list of everyday selling prices, if it has one that still exists. */
export async function findSellerOfferPriceList(container: MedusaContainer, sellerId: string): Promise<string | null> {
  const [row] = await storePricing(container).listManagedPriceLists({ seller_id: sellerId, kind: "offer" }, { take: 1 })
  if (!row) return null
  const lists = await pricingModule(container).listPriceLists({ id: [row.price_list_id] })
  return lists.length ? row.price_list_id : null
}

/**
 * The store's hidden list of everyday selling prices, made the first time it
 * is needed. If someone deleted it, a new one is made and recorded.
 */
export async function resolveSellerOfferPriceList(container: MedusaContainer, sellerId: string): Promise<string> {
  const existing = await findSellerOfferPriceList(container, sellerId)
  if (existing) return existing

  const priceList: CreatePriceListWorkflowInputDTO & { type: PriceListType } = {
    title: "Store selling prices",
    description: "Selling prices set on each product. Managed from the product page.",
    type: PriceListType.SALE,
    status: PriceListStatus.ACTIVE,
    prices: [],
  }
  const { result } = await createSellerPriceListsWorkflow(container).run({
    input: { seller_id: sellerId, price_lists_data: [priceList] },
  })
  const id = result[0].id
  const service = storePricing(container)
  const [row] = await service.listManagedPriceLists({ seller_id: sellerId, kind: "offer" }, { take: 1 })
  if (row) {
    await service.updateManagedPriceLists({ id: row.id, price_list_id: id })
  } else {
    await service.createManagedPriceLists({ seller_id: sellerId, price_list_id: id, kind: "offer" })
  }
  return id
}

/** The store's POS price lists (one per connected provider), by price list id. */
async function posPriceLists(container: MedusaContainer, sellerId: string): Promise<Map<string, string>> {
  const rows = (await integration(container).listStoreIntegrations({ seller_id: sellerId }, { take: null })) as {
    price_list_id?: string | null
    provider_id: string
  }[]
  return new Map(rows.filter((r) => !!r.price_list_id).map((r) => [r.price_list_id as string, r.provider_id]))
}

/** Price lists the store's pricing manages by itself: POS sync lists and the hidden offer list. */
export async function listSystemManagedPriceListIds(container: MedusaContainer, sellerId: string): Promise<string[]> {
  const [pos, offers] = await Promise.all([
    posPriceLists(container, sellerId),
    storePricing(container).listManagedPriceLists({ seller_id: sellerId, kind: "offer" }, { take: null }),
  ])
  return [...new Set([...pos.keys(), ...offers.map((o) => o.price_list_id)])]
}

/** Refuses changes to a price list the store's pricing manages by itself. */
export async function assertNotSystemManaged(container: MedusaContainer, sellerId: string, priceListId: string): Promise<void> {
  const ids = await listSystemManagedPriceListIds(container, sellerId)
  if (ids.includes(priceListId)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This price list is managed automatically. Prices synced from your POS update on each sync, and your own selling prices are set on each product's page."
    )
  }
}

/** Ask search to re-index these products (prices, MRP and discount shown in results). */
export async function emitProductsChanged(container: MedusaContainer, productIds: string[]): Promise<void> {
  const ids = [...new Set(productIds)].filter(Boolean)
  if (!ids.length) return
  await container.resolve<IEventBusModuleService>(Modules.EVENT_BUS).emit({ name: SearchEvents.PRODUCTS_CHANGED, data: { ids } })
}

type VariantRow = { id: string; title: string | null; sku: string | null; product_id: string; product?: { title?: string | null } | null; price_set?: { id: string } | null }
type PriceRow = { id: string; price_set_id: string; price_list_id?: string | null; currency_code: string; amount: number | string; rules_count?: number | null; min_quantity?: number | string | null }
type ListRow = {
  id: string
  title: string
  type: string
  status: string
  starts_at?: Date | string | null
  ends_at?: Date | string | null
  price_list_rules?: { attribute: string; value: string | string[] }[] | null
}

export type LoadedVariant = VendorVariantPricing & {
  product_id: string
  product_title: string
  price_set_id: string | null
  /** Price ids by price list, for writes. */
  list_price_ids: Map<string, string>
}

const groupIdsOf = (list: ListRow): string[] =>
  (list.price_list_rules ?? [])
    .filter((r) => r.attribute === GROUP_RULE)
    .flatMap((r) => (Array.isArray(r.value) ? r.value : [r.value]))
    .filter((v): v is string => typeof v === "string")

/**
 * Each variant's MRP, the store's own selling price, the POS price, and the
 * running sales, worked out as Medusa prices a cart for an anonymous shopper.
 * `excludePriceListIds`: sales to leave out, e.g. the one being edited.
 */
export async function loadVariantPricing(
  container: MedusaContainer,
  sellerId: string,
  where: { product_ids?: string[]; variant_ids?: string[] },
  options: { excludePriceListIds?: string[]; now?: Date } = {}
): Promise<{ currency_code: string; variants: LoadedVariant[] }> {
  const now = options.now ?? new Date()
  const currency = await sellerCurrency(container, sellerId)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const filters: Record<string, string[]> = {}
  if (where.product_ids) filters.product_id = where.product_ids
  if (where.variant_ids) filters.id = where.variant_ids
  if (!filters.product_id?.length && !filters.id?.length) return { currency_code: currency, variants: [] }

  const { data } = await query.graph({
    entity: "product_variant",
    fields: ["id", "title", "sku", "product_id", "product.title", "price_set.id"],
    filters,
  })
  const variants = data as unknown as VariantRow[]
  const priceSetIds = variants.map((v) => v.price_set?.id).filter((x): x is string => !!x)

  const pricing = pricingModule(container)
  const prices = (priceSetIds.length ? await pricing.listPrices({ price_set_id: priceSetIds }, { take: null }) : []) as unknown as PriceRow[]
  const listIds = [...new Set(prices.map((p) => p.price_list_id).filter((x): x is string => !!x))]
  const lists = (listIds.length
    ? await pricing.listPriceLists({ id: listIds }, { relations: ["price_list_rules"], take: null })
    : []) as unknown as ListRow[]
  const listById = new Map(lists.map((l) => [l.id, l]))

  const [offerListId, posLists] = await Promise.all([findSellerOfferPriceList(container, sellerId), posPriceLists(container, sellerId)])
  const excluded = new Set(options.excludePriceListIds ?? [])

  const items = (await integration(container).listIntegrationExternalItems(
    { seller_id: sellerId, variant_id: variants.map((v) => v.id) },
    { take: null }
  )) as { variant_id?: string | null; provider_id: string; price_hold_reason?: string | null }[]
  const itemByVariant = new Map(items.filter((i) => i.variant_id).map((i) => [i.variant_id as string, i]))

  const groupIds = [...new Set(lists.flatMap(groupIdsOf))]
  const groups = groupIds.length
    ? await container.resolve(Modules.CUSTOMER).listCustomerGroups({ id: groupIds }, { select: ["id", "name"], take: null })
    : []
  const groupName = new Map(groups.map((g) => [g.id, g.name ?? g.id]))

  const pricesBySet = new Map<string, PriceRow[]>()
  for (const p of prices) {
    if (p.currency_code?.toLowerCase() !== currency) continue
    const arr = pricesBySet.get(p.price_set_id) ?? []
    arr.push(p)
    pricesBySet.set(p.price_set_id, arr)
  }

  const out = variants.map((v): LoadedVariant => {
    const rows = v.price_set ? pricesBySet.get(v.price_set.id) ?? [] : []
    const listPriceIds = new Map<string, string>()
    let mrp: number | null = null
    let offer: number | null = null
    let pos: number | null = null
    let posProvider: string | null = null
    let publicSale: VendorVariantPricing["public_sale"] = null
    const groupSales: VariantGroupPrice[] = []
    for (const p of rows) {
      const amount = Number(p.amount)
      if (!p.price_list_id) {
        if (!p.rules_count && (p.min_quantity === null || p.min_quantity === undefined)) mrp = amount
        continue
      }
      listPriceIds.set(p.price_list_id, p.id)
      if (p.price_list_id === offerListId) {
        offer = amount
        continue
      }
      if (posLists.has(p.price_list_id)) {
        pos = amount
        posProvider = posLists.get(p.price_list_id) ?? null
        continue
      }
      if (excluded.has(p.price_list_id)) continue
      const list = listById.get(p.price_list_id)
      if (!list || !isRunning(list, now)) continue
      const gids = groupIdsOf(list)
      if (gids.length) {
        groupSales.push({ price_list_id: list.id, title: list.title, amount, customer_group_ids: gids, customer_group_names: gids.map((g) => groupName.get(g) ?? g) })
      } else if (!publicSale || amount < publicSale.amount) {
        const ends = list.ends_at ? new Date(list.ends_at).toISOString() : null
        publicSale = { price_list_id: list.id, title: list.title, amount, ends_at: ends }
      }
    }
    const item = itemByVariant.get(v.id)
    const isPos = !!item || pos !== null
    const eff = effectivePrice({ mrp, offer, pos, sale: publicSale?.amount ?? null })
    return {
      variant_id: v.id,
      title: v.title ?? "",
      sku: v.sku ?? null,
      currency_code: currency,
      mrp,
      manual_offer_price: offer,
      synced_selling_price: pos,
      is_pos_synced: isPos,
      pos_provider_id: posProvider ?? item?.provider_id ?? null,
      pos_price_hold_reason: item?.price_hold_reason ?? null,
      public_sale: publicSale,
      group_sales: groupSales.sort((a, b) => a.amount - b.amount),
      effective_price: eff.price,
      effective_source: eff.source,
      discount_pct: discountPct(mrp, eff.price),
      offer_overridden_by_pos: offer !== null && pos !== null && offer >= pos,
      product_id: v.product_id,
      product_title: v.product?.title ?? "",
      price_set_id: v.price_set?.id ?? null,
      list_price_ids: listPriceIds,
    }
  })
  return { currency_code: currency, variants: out }
}

/** Public shape of a loaded variant. */
export const toVariantPricing = (v: LoadedVariant): VendorVariantPricing => {
  const { product_id: _p, product_title: _t, price_set_id: _s, list_price_ids: _l, ...rest } = v
  return rest
}

/**
 * Saves a product's MRPs and selling prices. MRP goes on the variant (not for
 * POS-synced variants, whose MRP the POS sets); selling prices go in the
 * store's hidden offer list. A selling price equal to the MRP is removed.
 */
export async function writeProductPricing(
  container: MedusaContainer,
  sellerId: string,
  loaded: { currency_code: string; variants: LoadedVariant[] },
  changes: PricingChange[]
): Promise<void> {
  const byId = new Map(loaded.variants.map((v) => [v.variant_id, v]))
  const mrpUpdates = changes.filter((c) => {
    const cur = byId.get(c.variant_id)
    return cur && !cur.is_pos_synced && c.mrp !== undefined && c.mrp !== null && c.mrp !== cur.mrp
  })
  if (mrpUpdates.length) {
    await updateProductVariantsWorkflow(container).run({
      input: {
        product_variants: mrpUpdates.map((c) => ({ id: c.variant_id, prices: [{ currency_code: loaded.currency_code, amount: c.mrp as number }] })),
      },
    })
  }

  const wanted = changes.map((c) => {
    const cur = byId.get(c.variant_id) as LoadedVariant
    const mrp = c.mrp === undefined ? cur.mrp : c.mrp
    return { cur, target: offerToStore(c.offer_price, mrp) }
  })
  const needsList = wanted.some((w) => w.target !== null)
  const listId = needsList ? await resolveSellerOfferPriceList(container, sellerId) : await findSellerOfferPriceList(container, sellerId)
  if (!listId) return

  const create: { variant_id: string; currency_code: string; amount: number }[] = []
  const update: { id: string; variant_id: string; currency_code: string; amount: number }[] = []
  const remove: string[] = []
  for (const { cur, target } of wanted) {
    const priceId = cur.list_price_ids.get(listId)
    if (target === null) {
      if (priceId) remove.push(priceId)
    } else if (priceId) {
      if (cur.manual_offer_price !== target) update.push({ id: priceId, variant_id: cur.variant_id, currency_code: loaded.currency_code, amount: target })
    } else {
      create.push({ variant_id: cur.variant_id, currency_code: loaded.currency_code, amount: target })
    }
  }
  if (create.length || update.length || remove.length) {
    await batchPriceListPricesWorkflow(container).run({ input: { data: { id: listId, create, update, delete: remove } } })
  }
}

/** The products that have a price in any of these price lists. */
export async function productIdsForPriceLists(container: MedusaContainer, priceListIds: string[]): Promise<string[]> {
  if (!priceListIds.length) return []
  const prices = (await pricingModule(container).listPrices({ price_list_id: priceListIds }, { select: ["price_set_id"], take: null })) as unknown as { price_set_id: string }[]
  const setIds = [...new Set(prices.map((p) => p.price_set_id))]
  if (!setIds.length) return []
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product_variant_price_set", fields: ["variant_id"], filters: { price_set_id: setIds } })
  const variantIds = (data as { variant_id: string }[]).map((r) => r.variant_id)
  if (!variantIds.length) return []
  const variants = await container.resolve(Modules.PRODUCT).listProductVariants({ id: variantIds }, { select: ["product_id"], take: null })
  return [...new Set(variants.map((v) => v.product_id as string))]
}
