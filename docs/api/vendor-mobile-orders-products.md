# Vendor mobile app: orders and products helpers

All need a signed-in member (`Authorization: Bearer <access_token>`) and the store
(`x-seller-id`). Roles and branch limits apply as in the vendor panel.

## Slim order list

```http
GET /vendor/orders?view=compact&limit=20&offset=0&status_group=pending
```

Same filters as the normal list (`q`, `status_group`, `store_status`, `stock_location_id`,
`created_at`, …); each order comes back as:

```json
{
  "id": "order_…", "display_id": 113, "status": "pending", "created_at": "…",
  "currency_code": "inr", "total": 200, "paid_total": 0,
  "payment_status": "not_paid", "fulfillment_status": "not_fulfilled",
  "store_status": { "status": "order_placed", "display_name": "Order placed", "color": "#2563EB" },
  "payment_mode": "cod", "fulfillment_type": "delivery",
  "stock_location": { "id": "sloc_…", "name": "Main branch" },
  "delivery_slot": null, "item_count": 2,
  "shipping_address": { "first_name": "…", "last_name": "…", "phone": "…", "city": "…", "postal_code": "…" },
  "items": [{ "id": "ordli_…", "title": "Tea", "variant_title": "Small", "thumbnail": null, "quantity": 2, "unit_price": 100 }]
}
```

Open an order with `GET /vendor/orders/:id` for the full detail. `view=full` (or no
`view`) gives the normal list; sending your own `fields` overrides `view`. Any other
`view` → 400.

## Mark a whole product available / out of stock

```http
POST /vendor/products/:id/availability
{ "is_available": false }
{ "is_available": false, "unavailable_until": "2026-12-21T09:00:00Z" }
{ "is_available": true, "variant_ids": ["variant_…"] }
→ 200 { "product_id": "prod_…", "variants": [{ "variant_id": "variant_…", "is_available": false, "unavailable_until": null }] }
```

Without `variant_ids` every variant of the product changes. With `unavailable_until`
the variants come back on sale by themselves at that time. Independent of stock.
404 for another store's product or a variant not on this product. Needs `product:update`.
One variant: `POST /vendor/products/:id/variants/:variant_id/availability` (same body).

## Scan a barcode or SKU

```http
GET /vendor/mobile/product-lookup?code=8901234567890
→ 200 {
  "code": "8901234567890",
  "matches": [{
    "matched_on": ["barcode"],
    "product": { "id": "prod_…", "title": "Tea", "thumbnail": null, "status": "published" },
    "variant": { "id": "variant_…", "title": "Small", "sku": "TEA-S", "barcode": "8901234567890",
                 "is_available": true, "unavailable_until": null }
  }]
}
```

Exact match on SKU, barcode, EAN or UPC, only the store's own products (empty `matches`
when nothing matches). Needs `product:read`. Typical scan-to-toggle: scan → lookup →
`POST /vendor/products/:id/availability` with the `variant_ids` from the match.
