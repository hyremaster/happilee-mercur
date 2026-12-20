export const vendorOrderFields = [
  "id",
  "display_id",
  "status",
  "email",
  "currency_code",
  "region_id",
  "customer_id",
  "sales_channel_id",
  "created_at",
  "updated_at",
  "canceled_at",
  "metadata",
  "*items",
  "*items.variant",
  "*items.variant.product",
  "*shipping_address",
  "*billing_address",
  "*shipping_methods",
  "*payment_collections",
  "*fulfillments",
  "*summary",
]

export const vendorOrderQueryConfig = {
  list: {
    defaults: vendorOrderFields,
    isList: true,
  },
  retrieve: {
    defaults: vendorOrderFields,
    isList: false,
  },
}

export const vendorOrderChangesFields = [
  "id",
  "order_id",
  "version",
  "change_type",
  "status",
  "created_by",
  "confirmed_by",
  "canceled_by",
  "created_at",
  "updated_at",
  "confirmed_at",
  "canceled_at",
  "*actions",
]

export const vendorOrderChangesQueryConfig = {
  list: {
    defaults: vendorOrderChangesFields,
    isList: true,
  },
}

/**
 * `GET /vendor/orders?view=compact`: what a phone's order list needs, much
 * smaller than the default (no addresses beyond name/phone/area, no payment
 * or fulfilment records). Store status, branch, item count and slot are added
 * as usual.
 */
export const vendorOrderCompactFields = [
  "id",
  "display_id",
  "status",
  "created_at",
  "currency_code",
  // Stored totals; asking for "total" makes Medusa compute every total on every item.
  "*summary",
  "shipping_address.first_name",
  "shipping_address.last_name",
  "shipping_address.phone",
  "shipping_address.city",
  "shipping_address.postal_code",
  "items.id",
  "items.title",
  "items.variant_title",
  "items.thumbnail",
  "items.quantity",
]

type CompactSource = {
  id: string
  display_id?: number
  status?: string
  created_at?: Date | string
  currency_code?: string
  summary?: { current_order_total?: number; paid_total?: number } | null
  shipping_address?: Record<string, unknown> | null
  items?: { id: string; title?: string; variant_title?: string | null; thumbnail?: string | null; quantity?: number; unit_price?: number }[]
  payment_status?: string
  fulfillment_status?: string
  store_status?: unknown
  payment_mode?: unknown
  item_count?: number
  stock_location?: unknown
  fulfillment_type?: unknown
  delivery_slot?: unknown
}

/** The compact list row: only what a phone's order list shows. */
export const toCompactOrder = (order: CompactSource) => ({
  id: order.id,
  display_id: order.display_id,
  status: order.status,
  created_at: order.created_at,
  currency_code: order.currency_code,
  total: order.summary?.current_order_total ?? null,
  paid_total: order.summary?.paid_total ?? null,
  payment_status: order.payment_status,
  fulfillment_status: order.fulfillment_status,
  store_status: order.store_status,
  payment_mode: order.payment_mode,
  fulfillment_type: order.fulfillment_type,
  stock_location: order.stock_location,
  delivery_slot: order.delivery_slot,
  item_count: order.item_count,
  shipping_address: order.shipping_address
    ? {
        first_name: order.shipping_address.first_name ?? null,
        last_name: order.shipping_address.last_name ?? null,
        phone: order.shipping_address.phone ?? null,
        city: order.shipping_address.city ?? null,
        postal_code: order.shipping_address.postal_code ?? null,
      }
    : null,
  items: (order.items ?? []).map((item) => ({
    id: item.id,
    title: item.title,
    variant_title: item.variant_title ?? null,
    thumbnail: item.thumbnail ?? null,
    quantity: item.quantity,
    unit_price: item.unit_price,
  })),
})
