import {
  batchPriceListPricesWorkflow,
  deletePriceListsWorkflow,
  updatePriceListsWorkflow,
} from "@medusajs/core-flows"
import type { CreatePriceListWorkflowInputDTO, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules, PriceListStatus, PriceListType } from "@medusajs/framework/utils"
import {
  MercurModules,
  type SaleRule,
  type SaleVariantLine,
  type VendorSaleDTO,
} from "@mercurjs/types"

import type { StorePricingModuleService } from "../../../modules/store-pricing"
import { createSellerPriceListsWorkflow } from "../../price-list/workflows/create-seller-price-lists"
import { planSaleLines, saleState } from "./pricing-math"
import {
  emitProductsChanged,
  listSystemManagedPriceListIds,
  loadVariantPricing,
  productIdsForPriceLists,
  sellerCurrency,
} from "./store-pricing"

const GROUP_RULE = "customer.groups.id"

export type SaleInput = {
  title: string
  description?: string | null
  status: "active" | "draft"
  starts_at?: string | null
  ends_at?: string | null
  customer_group_ids: string[]
  rule: SaleRule
  product_ids: string[]
}

type ManagedRow = {
  id: string
  price_list_id: string
  kind: "offer" | "sale"
  discount_type: SaleRule["discount_type"] | null
  discount_value: number | null
  round_down: boolean
  include_unchanged: boolean
  product_ids: unknown
  mrp_snapshot: unknown
}

type ListRow = {
  id: string
  title: string
  description: string | null
  status: string
  type: string
  starts_at?: Date | string | null
  ends_at?: Date | string | null
  created_at: Date | string
  updated_at: Date | string
  price_list_rules?: { attribute: string; value: string | string[] }[] | null
}

const service = (c: MedusaContainer) => c.resolve<StorePricingModuleService>(MercurModules.STORE_PRICING)
const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null)
const strings = (v: unknown): string[] => {
  const arr = Array.isArray(v) ? v : v && typeof v === "object" && Array.isArray((v as { values?: unknown }).values) ? (v as { values: unknown[] }).values : []
  return arr.filter((x): x is string => typeof x === "string")
}
const snapshotOf = (v: unknown): Record<string, number> =>
  v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, n]) => typeof n === "number") as [string, number][]) : {}
const groupIdsOf = (list: ListRow) =>
  (list.price_list_rules ?? []).filter((r) => r.attribute === GROUP_RULE).flatMap((r) => (Array.isArray(r.value) ? r.value : [r.value]))
const ruleOf = (row: ManagedRow | undefined): SaleRule | null =>
  row && row.discount_type && row.discount_value !== null
    ? { discount_type: row.discount_type, discount_value: Number(row.discount_value), round_down: row.round_down, include_unchanged: row.include_unchanged }
    : null

/** The store's own price lists, minus the ones its pricing manages by itself. */
async function sellerSaleListIds(container: MedusaContainer, sellerId: string): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "price_list_seller", fields: ["price_list_id"], filters: { seller_id: sellerId } })
  const system = new Set(await listSystemManagedPriceListIds(container, sellerId))
  return (data as { price_list_id: string }[]).map((r) => r.price_list_id).filter((id) => !system.has(id))
}

/** A sale of this store, or a 404 (another store's list, or one managed automatically). */
export async function assertSellerSale(container: MedusaContainer, sellerId: string, id: string): Promise<void> {
  const ids = await sellerSaleListIds(container, sellerId)
  if (!ids.includes(id)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Sale with id: ${id} was not found`)
  }
}

async function loadSales(container: MedusaContainer, sellerId: string, ids: string[]): Promise<VendorSaleDTO[]> {
  if (!ids.length) return []
  const pricing = container.resolve(Modules.PRICING)
  const lists = (await pricing.listPriceLists({ id: ids }, { relations: ["price_list_rules"], take: null })) as unknown as ListRow[]
  const rows = (await service(container).listManagedPriceLists({ price_list_id: ids }, { take: null })) as unknown as ManagedRow[]
  const rowByList = new Map(rows.map((r) => [r.price_list_id, r]))
  const prices = (await pricing.listPrices({ price_list_id: ids }, { select: ["price_list_id"], take: null })) as unknown as { price_list_id: string }[]
  const pricedCount = new Map<string, number>()
  for (const p of prices) pricedCount.set(p.price_list_id, (pricedCount.get(p.price_list_id) ?? 0) + 1)

  const snapshotVariantIds = [...new Set(rows.flatMap((r) => Object.keys(snapshotOf(r.mrp_snapshot))))]
  const currentMrp = new Map<string, number | null>()
  if (snapshotVariantIds.length) {
    const loaded = await loadVariantPricing(container, sellerId, { variant_ids: snapshotVariantIds })
    for (const v of loaded.variants) currentMrp.set(v.variant_id, v.mrp)
  }
  const groupIds = [...new Set(lists.flatMap(groupIdsOf))]
  const groups = groupIds.length
    ? await container.resolve(Modules.CUSTOMER).listCustomerGroups({ id: groupIds }, { select: ["id", "name"], take: null })
    : []
  const groupName = new Map(groups.map((g) => [g.id, g.name ?? g.id]))
  const now = new Date()

  return lists
    .map((list): VendorSaleDTO => {
      const row = rowByList.get(list.id)
      const snapshot = snapshotOf(row?.mrp_snapshot)
      const changed = Object.entries(snapshot).filter(([vid, mrp]) => currentMrp.has(vid) && currentMrp.get(vid) !== mrp).length
      const gids = groupIdsOf(list)
      return {
        id: list.id,
        title: list.title,
        description: list.description ?? null,
        state: saleState(list, now),
        status: list.status,
        starts_at: iso(list.starts_at),
        ends_at: iso(list.ends_at),
        customer_group_ids: gids,
        customer_group_names: gids.map((g) => groupName.get(g) ?? g),
        rule: ruleOf(row),
        product_ids: strings(row?.product_ids),
        priced_variant_count: pricedCount.get(list.id) ?? 0,
        mrp_changed_variant_count: changed,
        created_at: iso(list.created_at) as string,
        updated_at: iso(list.updated_at) as string,
      }
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export async function listSales(container: MedusaContainer, sellerId: string): Promise<VendorSaleDTO[]> {
  return loadSales(container, sellerId, await sellerSaleListIds(container, sellerId))
}

export async function getSale(container: MedusaContainer, sellerId: string, id: string): Promise<VendorSaleDTO> {
  await assertSellerSale(container, sellerId, id)
  const [sale] = await loadSales(container, sellerId, [id])
  return sale
}

/** Rejects products that aren't this store's. */
async function assertSellerProducts(container: MedusaContainer, sellerId: string, productIds: string[]): Promise<void> {
  if (!productIds.length) return
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product_seller", fields: ["product_id"], filters: { seller_id: sellerId, product_id: productIds } })
  const own = new Set((data as { product_id: string }[]).map((r) => r.product_id))
  const foreign = productIds.filter((id) => !own.has(id))
  if (foreign.length) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `These products aren't in your store: ${foreign.join(", ")}`)
  }
}

/** Each chosen product's variants, with what shoppers pay now and what the sale would give. */
export async function previewSale(
  container: MedusaContainer,
  sellerId: string,
  input: { product_ids: string[]; rule: SaleRule; exclude_price_list_id?: string | null }
): Promise<SaleVariantLine[]> {
  const productIds = [...new Set(input.product_ids)]
  await assertSellerProducts(container, sellerId, productIds)
  const loaded = await loadVariantPricing(container, sellerId, { product_ids: productIds }, {
    excludePriceListIds: input.exclude_price_list_id ? [input.exclude_price_list_id] : [],
  })
  const plan = planSaleLines(
    loaded.variants.map((v) => ({ variant_id: v.variant_id, mrp: v.mrp, current_price: v.effective_price })),
    input.rule
  )
  const planById = new Map(plan.map((p) => [p.variant_id, p]))
  const order = new Map(productIds.map((id, i) => [id, i]))
  return loaded.variants
    .map((v): SaleVariantLine => {
      const p = planById.get(v.variant_id)
      return {
        product_id: v.product_id,
        product_title: v.product_title,
        variant_id: v.variant_id,
        variant_title: v.title,
        mrp: v.mrp,
        current_price: v.effective_price,
        current_source: v.effective_source,
        sale_price: p?.sale_price ?? null,
        lowers_price: p?.lowers_price ?? false,
        will_save: p?.will_save ?? false,
      }
    })
    .sort((a, b) => (order.get(a.product_id) ?? 0) - (order.get(b.product_id) ?? 0))
}

const rulesFor = (groupIds: string[]): Record<string, string[]> => (groupIds.length ? { [GROUP_RULE]: groupIds } : {})

async function saveManagedRow(container: MedusaContainer, sellerId: string, priceListId: string, input: SaleInput, lines: SaleVariantLine[]) {
  const data = {
    seller_id: sellerId,
    price_list_id: priceListId,
    kind: "sale" as const,
    discount_type: input.rule.discount_type,
    discount_value: input.rule.discount_value,
    round_down: input.rule.round_down,
    include_unchanged: input.rule.include_unchanged,
    product_ids: { values: [...new Set(input.product_ids)] },
    mrp_snapshot: Object.fromEntries(lines.filter((l) => l.will_save && l.mrp !== null).map((l) => [l.variant_id, l.mrp as number])),
  }
  const [row] = await service(container).listManagedPriceLists({ price_list_id: priceListId }, { take: 1 })
  if (row) await service(container).updateManagedPriceLists({ id: row.id, ...data })
  else await service(container).createManagedPriceLists(data)
}

/** Makes a sale: its prices are worked out from each variant's MRP by the rule. */
export async function createSale(container: MedusaContainer, sellerId: string, input: SaleInput): Promise<VendorSaleDTO> {
  const currency = await sellerCurrency(container, sellerId)
  const lines = await previewSale(container, sellerId, { product_ids: input.product_ids, rule: input.rule })
  const priceList: CreatePriceListWorkflowInputDTO & { type: PriceListType } = {
    title: input.title,
    description: input.description ?? "",
    type: PriceListType.SALE,
    status: input.status === "active" ? PriceListStatus.ACTIVE : PriceListStatus.DRAFT,
    starts_at: input.starts_at ?? null,
    ends_at: input.ends_at ?? null,
    rules: rulesFor(input.customer_group_ids),
    prices: lines.filter((l) => l.will_save).map((l) => ({ variant_id: l.variant_id, currency_code: currency, amount: l.sale_price as number })),
  }
  const { result } = await createSellerPriceListsWorkflow(container).run({ input: { seller_id: sellerId, price_lists_data: [priceList] } })
  const id = result[0].id
  await saveManagedRow(container, sellerId, id, input, lines)
  await emitProductsChanged(container, input.product_ids)
  return getSale(container, sellerId, id)
}

/**
 * Changes a sale. With a rule and products, its prices are worked out again
 * from today's MRPs; without them only its details change.
 */
export async function updateSale(
  container: MedusaContainer,
  sellerId: string,
  id: string,
  input: Partial<Omit<SaleInput, "rule" | "product_ids">> & { rule?: SaleRule; product_ids?: string[] }
): Promise<VendorSaleDTO> {
  await assertSellerSale(container, sellerId, id)
  const before = await productIdsForPriceLists(container, [id])
  const details: Record<string, unknown> = { id }
  if (input.title !== undefined) details.title = input.title
  if (input.description !== undefined) details.description = input.description ?? ""
  if (input.status !== undefined) details.status = input.status === "active" ? PriceListStatus.ACTIVE : PriceListStatus.DRAFT
  if (input.starts_at !== undefined) details.starts_at = input.starts_at
  if (input.ends_at !== undefined) details.ends_at = input.ends_at
  if (input.customer_group_ids !== undefined) details.rules = rulesFor(input.customer_group_ids)
  if (Object.keys(details).length > 1) {
    await updatePriceListsWorkflow(container).run({ input: { price_lists_data: [details as { id: string }] } })
  }

  let after = before
  if (input.rule && input.product_ids) {
    const currency = await sellerCurrency(container, sellerId)
    const lines = await previewSale(container, sellerId, { product_ids: input.product_ids, rule: input.rule, exclude_price_list_id: id })
    const existing = (await container.resolve(Modules.PRICING).listPrices({ price_list_id: [id] }, { select: ["id"], take: null })) as unknown as { id: string }[]
    await batchPriceListPricesWorkflow(container).run({
      input: {
        data: {
          id,
          create: lines.filter((l) => l.will_save).map((l) => ({ variant_id: l.variant_id, currency_code: currency, amount: l.sale_price as number })),
          update: [],
          delete: existing.map((p) => p.id),
        },
      },
    })
    const current = await getSale(container, sellerId, id)
    await saveManagedRow(
      container,
      sellerId,
      id,
      {
        title: input.title ?? current.title,
        status: current.status === "active" ? "active" : "draft",
        customer_group_ids: input.customer_group_ids ?? current.customer_group_ids,
        rule: input.rule,
        product_ids: input.product_ids,
      },
      lines
    )
    after = input.product_ids
  }
  await emitProductsChanged(container, [...before, ...after])
  return getSale(container, sellerId, id)
}

export async function deleteSale(container: MedusaContainer, sellerId: string, id: string): Promise<void> {
  await assertSellerSale(container, sellerId, id)
  const products = await productIdsForPriceLists(container, [id])
  await deletePriceListsWorkflow(container).run({ input: { ids: [id] } })
  const rows = await service(container).listManagedPriceLists({ price_list_id: id }, { take: null })
  if (rows.length) await service(container).softDeleteManagedPriceLists(rows.map((r) => r.id))
  await emitProductsChanged(container, products)
}

/** A copy of a sale as an unscheduled draft, prices worked out again from today's MRPs. */
export async function duplicateSale(container: MedusaContainer, sellerId: string, id: string, title: string): Promise<VendorSaleDTO> {
  const sale = await getSale(container, sellerId, id)
  const productIds = sale.product_ids.length ? sale.product_ids : await productIdsForPriceLists(container, [id])
  if (!sale.rule) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This price list has no discount rule, so it can't be copied as a sale.")
  }
  return createSale(container, sellerId, {
    title,
    description: sale.description,
    status: "draft",
    starts_at: null,
    ends_at: null,
    customer_group_ids: sale.customer_group_ids,
    rule: sale.rule,
    product_ids: productIds,
  })
}

/** Ends a sale now. */
export async function endSale(container: MedusaContainer, sellerId: string, id: string): Promise<VendorSaleDTO> {
  return updateSale(container, sellerId, id, { ends_at: new Date().toISOString() })
}

/** The variants a sale has prices for, with what shoppers pay without it. */
export async function saleLines(container: MedusaContainer, sellerId: string, id: string): Promise<SaleVariantLine[]> {
  const productIds = await productIdsForPriceLists(container, [id])
  const loaded = await loadVariantPricing(container, sellerId, { product_ids: productIds }, { excludePriceListIds: [id] })
  const prices = (await container.resolve(Modules.PRICING).listPrices({ price_list_id: [id] }, { select: ["price_set_id", "amount"], take: null })) as unknown as {
    price_set_id: string
    amount: number | string
  }[]
  const amountBySet = new Map(prices.map((p) => [p.price_set_id, Number(p.amount)]))
  return loaded.variants
    .filter((v) => v.price_set_id && amountBySet.has(v.price_set_id))
    .map((v) => {
      const sale = amountBySet.get(v.price_set_id as string) as number
      return {
        product_id: v.product_id,
        product_title: v.product_title,
        variant_id: v.variant_id,
        variant_title: v.title,
        mrp: v.mrp,
        current_price: v.effective_price,
        current_source: v.effective_source,
        sale_price: sale,
        lowers_price: v.effective_price === null || sale < v.effective_price,
        will_save: true,
      }
    })
}
