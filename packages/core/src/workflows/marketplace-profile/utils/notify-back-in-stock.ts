import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import type IntegrationModuleService from "../../../modules/integration/service"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import { applyStoreHandles } from "./store-product-handles"

/**
 * Placeholders sent to the approved Happilee WhatsApp restock template
 * (`RESTOCK_ALERT_TEMPLATE` or `store_profile.metadata.restock_template_name`).
 */
export const RESTOCK_ALERT_PARAMS = [
  "customer_name",
  "product_name",
  "branch_name",
  "store_name",
  "product_url",
] as const

export type RestockTransition = {
  inventory_item_id: string
  location_id: string
  seller_id?: string
}

export type RestockNotifyResult = {
  matched: number
  sent: number
  failed: number
  skipped: number
}

export type StockSubscriptionLike = {
  id: string
  seller_id: string
  customer_id?: string | null
  phone: string
  product_id: string
  variant_id?: string | null
  stock_location_id?: string | null
  status: string
}

export type RestockedVariantLocation = {
  seller_id: string
  product_id: string
  variant_id: string
  location_id: string
}

const MAX_PARAM_LENGTH = 200
const cleanParam = (v: string) =>
  v.replace(/\s+/g, " ").trim().slice(0, MAX_PARAM_LENGTH) || "-"

const normalizePhone = (v: string) => {
  const digits = v.replace(/[^\d]/g, "")
  return digits ? `+${digits}` : ""
}

const allowedRestockPhones = (
  env: Record<string, string | undefined> = process.env
): Set<string> | null => {
  const raw = env.RESTOCK_ALERT_ALLOWED_PHONES?.trim()
  return raw ? new Set(raw.split(",").map(normalizePhone).filter(Boolean)) : null
}

const maskPhone = (phone: string) =>
  phone.length >= 6 ? `${phone.slice(0, 3)}…${phone.slice(-2)}` : "***"

/**
 * Pure matcher: returns every active subscription satisfied by a restocked
 * `(seller_id, product_id, variant_id, location_id)` transition.
 *
 * - A subscription with `variant_id == null` matches any restocked variant of the product.
 * - A subscription with `stock_location_id == null` matches any restocked branch.
 */
export function matchSubscriptionsForRestock<T extends StockSubscriptionLike>(
  subscriptions: T[],
  events: RestockedVariantLocation[]
): Array<{ subscription: T; event: RestockedVariantLocation }> {
  const matched: Array<{ subscription: T; event: RestockedVariantLocation }> = []
  const seenSubIds = new Set<string>()

  for (const sub of subscriptions) {
    if (sub.status !== "active" || seenSubIds.has(sub.id)) {
      continue
    }
    const hit = events.find(
      (ev) =>
        ev.seller_id === sub.seller_id &&
        ev.product_id === sub.product_id &&
        (!sub.variant_id || sub.variant_id === ev.variant_id) &&
        (!sub.stock_location_id || sub.stock_location_id === ev.location_id)
    )
    if (hit) {
      seenSubIds.add(sub.id)
      matched.push({ subscription: sub, event: hit })
    }
  }

  return matched
}

/**
 * Called whenever one or more `(inventory_item_id, location_id)` levels
 * transition from out-of-stock (`<= 0`) to in-stock (`> 0`).
 *
 * Looks up active `stock_subscription` rows matching the restocked products &
 * branches, dispatches WhatsApp restock template messages via the store's
 * Happilee messaging integration, and marks delivered rows as `notified`.
 *
 * Never throws: notification failures are logged and never roll back inventory writes.
 */
export async function notifyRestockedInventoryItems(
  container: MedusaContainer,
  transitions: RestockTransition[]
): Promise<RestockNotifyResult> {
  const empty: RestockNotifyResult = { matched: 0, sent: 0, failed: 0, skipped: 0 }
  if (!transitions.length) {
    return empty
  }

  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    // Deduplicate transitions by (inventory_item_id, location_id)
    const uniqueTransitions = Array.from(
      new Map(
        transitions
          .filter((t) => t.inventory_item_id && t.location_id)
          .map((t) => [`${t.inventory_item_id}:${t.location_id}`, t])
      ).values()
    )
    if (!uniqueTransitions.length) {
      return empty
    }

    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const itemIds = [...new Set(uniqueTransitions.map((t) => t.inventory_item_id))]

    // 1. Map inventory_item_id -> variant -> product
    const { data: variantInvLinks } = await query.graph({
      entity: "product_variant_inventory_item",
      fields: ["inventory_item_id", "variant_id", "variant.product_id"],
      filters: { inventory_item_id: itemIds },
    })

    const variantsByItem = new Map<
      string,
      Array<{ variant_id: string; product_id: string }>
    >()
    const productIds = new Set<string>()
    for (const row of variantInvLinks as Array<{
      inventory_item_id?: string
      variant_id?: string
      variant?: { product_id?: string }
    }>) {
      if (!row.inventory_item_id || !row.variant_id || !row.variant?.product_id) {
        continue
      }
      const list = variantsByItem.get(row.inventory_item_id) ?? []
      list.push({
        variant_id: row.variant_id,
        product_id: row.variant.product_id,
      })
      variantsByItem.set(row.inventory_item_id, list)
      productIds.add(row.variant.product_id)
    }

    if (!productIds.size) {
      return empty
    }

    // 2. Fast-path check: any active subscriptions for these products at all?
    const profileService = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const activeSubs = (await profileService.listStockSubscriptions(
      {
        status: "active",
        product_id: Array.from(productIds),
      },
      { take: 1000 }
    )) as unknown as StockSubscriptionLike[]

    if (!activeSubs.length) {
      return empty
    }

    // 3. Resolve seller ownership for products whose transition didn't carry seller_id
    const { data: sellerLinks } = await query.graph({
      entity: "product_seller",
      fields: ["product_id", "seller_id"],
      filters: { product_id: Array.from(productIds) },
    })
    const sellerByProduct = new Map<string, string>()
    for (const link of sellerLinks as Array<{
      product_id?: string
      seller_id?: string
    }>) {
      if (link.product_id && link.seller_id) {
        sellerByProduct.set(link.product_id, link.seller_id)
      }
    }

    const events: RestockedVariantLocation[] = []
    for (const t of uniqueTransitions) {
      const pairs = variantsByItem.get(t.inventory_item_id) ?? []
      for (const pair of pairs) {
        const sellerId = t.seller_id || sellerByProduct.get(pair.product_id)
        if (!sellerId) continue
        events.push({
          seller_id: sellerId,
          product_id: pair.product_id,
          variant_id: pair.variant_id,
          location_id: t.location_id,
        })
      }
    }

    const matches = matchSubscriptionsForRestock(activeSubs, events)
    if (!matches.length) {
      return empty
    }

    const result: RestockNotifyResult = {
      matched: matches.length,
      sent: 0,
      failed: 0,
      skipped: 0,
    }

    // 4. Hydrate metadata for matched products, locations, sellers, customers
    const matchedProductIds = [...new Set(matches.map((m) => m.event.product_id))]
    const matchedLocationIds = [...new Set(matches.map((m) => m.event.location_id))]
    const matchedSellerIds = [...new Set(matches.map((m) => m.event.seller_id))]
    const matchedCustomerIds = [
      ...new Set(
        matches
          .map((m) => m.subscription.customer_id)
          .filter((id): id is string => Boolean(id))
      ),
    ]

    const [
      { data: productsRaw },
      { data: locationsRaw },
      { data: sellersRaw },
      storeProfiles,
    ] = await Promise.all([
      query.graph({
        entity: "product",
        fields: ["id", "title", "handle"],
        filters: { id: matchedProductIds },
      }),
      query.graph({
        entity: "stock_location",
        fields: ["id", "name"],
        filters: { id: matchedLocationIds },
      }),
      query.graph({
        entity: "seller",
        fields: ["id", "name", "handle"],
        filters: { id: matchedSellerIds },
      }),
      profileService.listStoreProfiles({ seller_id: matchedSellerIds }),
    ])

    const products = productsRaw as Array<{
      id: string
      title?: string | null
      handle?: string | null
    }>
    await applyStoreHandles(container, products)

    const productById = new Map(products.map((p) => [p.id, p]))
    const locationById = new Map(
      (locationsRaw as Array<{ id: string; name?: string | null }>).map((l) => [
        l.id,
        l.name ?? "your branch",
      ])
    )
    const sellerById = new Map(
      (
        sellersRaw as Array<{
          id: string
          name?: string | null
          handle?: string | null
        }>
      ).map((s) => [s.id, s])
    )
    const profileBySeller = new Map(
      storeProfiles.map((p) => [p.seller_id, p])
    )

    const customerNameById = new Map<string, string>()
    if (matchedCustomerIds.length) {
      try {
        const customerService = container.resolve(Modules.CUSTOMER) as {
          listCustomers: (
            filters: { id: string[] },
            config?: { select?: string[] }
          ) => Promise<Array<{ id: string; first_name?: string | null }>>
        }
        const customers = await customerService.listCustomers(
          { id: matchedCustomerIds },
          { select: ["id", "first_name"] }
        )
        for (const c of customers) {
          if (c.first_name?.trim()) {
            customerNameById.set(c.id, c.first_name.trim())
          }
        }
      } catch {
        // Optional cosmetic name lookup; fall back to "Customer".
      }
    }

    // 5. Dispatch WhatsApp alerts grouped by seller
    const integration = container.resolve<IntegrationModuleService>(
      MercurModules.INTEGRATION
    )
    const defaultProviderId =
      process.env.RESTOCK_ALERT_PROVIDER?.trim() || "happilee"
    const defaultTemplate = process.env.RESTOCK_ALERT_TEMPLATE?.trim() || ""
    const language = process.env.RESTOCK_ALERT_LANGUAGE?.trim() || "en"
    const storefrontOrigin = (
      process.env.STOREFRONT_URL ||
      process.env.KXPHARMA_STOREFRONT_URL ||
      ""
    )
      .trim()
      .replace(/\/$/, "")
    const allowedPhones = allowedRestockPhones()

    const connectionCache = new Map<
      string,
      Awaited<ReturnType<IntegrationModuleService["getConnectionInput"]>>
    >()

    for (const { subscription, event } of matches) {
      if (allowedPhones && !allowedPhones.has(normalizePhone(subscription.phone))) {
        result.skipped++
        continue
      }

      const profile = profileBySeller.get(event.seller_id) as
        | { metadata?: Record<string, unknown> | null }
        | undefined
      const meta = (profile?.metadata ?? {}) as Record<string, unknown>
      const template =
        (typeof meta.restock_template_name === "string" &&
          meta.restock_template_name.trim()) ||
        defaultTemplate

      if (!template) {
        logger.warn(
          `Back-in-stock alert skipped for ${subscription.id}: RESTOCK_ALERT_TEMPLATE not configured`
        )
        result.skipped++
        continue
      }

      const providerId =
        (typeof meta.restock_provider_id === "string" &&
          meta.restock_provider_id.trim()) ||
        defaultProviderId

      const connKey = `${event.seller_id}:${providerId}`
      if (!connectionCache.has(connKey)) {
        connectionCache.set(
          connKey,
          await integration.getConnectionInput(event.seller_id, providerId)
        )
      }
      const connection = connectionCache.get(connKey)
      if (!connection) {
        logger.warn(
          `Back-in-stock alert skipped for ${subscription.id}: seller ${event.seller_id} has no active '${providerId}' messaging connection`
        )
        result.skipped++
        continue
      }

      const prod = productById.get(event.product_id)
      const seller = sellerById.get(event.seller_id)
      const branchName = locationById.get(event.location_id) ?? "your store"
      const customerName =
        (subscription.customer_id &&
          customerNameById.get(subscription.customer_id)) ||
        "Customer"
      const handle = prod?.handle || event.product_id
      const productUrl = storefrontOrigin
        ? `${storefrontOrigin}/p/${handle}`
        : `/p/${handle}`

      const values: Record<(typeof RESTOCK_ALERT_PARAMS)[number], string> = {
        customer_name: customerName,
        product_name: prod?.title || "Your requested item",
        branch_name: branchName,
        store_name: seller?.name || "Our store",
        product_url: productUrl,
      }
      const params = RESTOCK_ALERT_PARAMS.map((name) => ({
        name,
        value: cleanParam(values[name]),
      }))

      try {
        const sent = await integration.sendMessagingTemplate(
          providerId,
          connection,
          {
            to: subscription.phone,
            template,
            language,
            params,
          }
        )
        await profileService.updateStockSubscriptions({
          id: subscription.id,
          status: "notified",
          notified_at: new Date(),
          provider_message_id: sent.message_id ?? null,
          last_error: null,
        })
        result.sent++
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.warn(
          `Back-in-stock WhatsApp alert failed for ${subscription.id} (${maskPhone(subscription.phone)}): ${msg}`
        )
        await profileService.updateStockSubscriptions({
          id: subscription.id,
          last_error: msg.slice(0, 500),
        })
        result.failed++
      }
    }

    return result
  } catch (err) {
    logger.error(
      `Back-in-stock notification hook failed: ${err instanceof Error ? err.message : String(err)}`
    )
    return empty
  }
}
