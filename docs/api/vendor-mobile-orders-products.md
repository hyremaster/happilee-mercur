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

## Order history

```
GET /vendor/orders?view=compact&status_group=history&limit=20&offset=0
```

Orders that are finished: delivered or cancelled, newest order first. Rows are the same as in
the slim list above; `store_status.status` is `delivered` or `cancelled`. For one tab each, use
`status_group=completed` or `status_group=canceled`. Search (`q`), branch (`stock_location_id`)
and order date (`created_at[$gte]`, `created_at[$lte]`) work too.

## Orders today and in all

```
GET /vendor/mobile/order-summary
GET /vendor/mobile/order-summary?stock_location_id=<branch_id>
```

```json
{
  "order_summary": {
    "today": { "total": 3, "pending": 1, "in_progress": 1, "completed": 0, "canceled": 1 },
    "all_time": { "total": 5, "pending": 1, "in_progress": 1, "completed": 2, "canceled": 1 },
    "today_starts_at": "2026-01-14T18:30:00.000Z",
    "timezone": "Asia/Kolkata"
  }
}
```

- `today` is orders **placed** since midnight in India. An older order delivered today counts in
  `all_time.completed`, not in `today.completed`.
- `total` includes cancelled orders.
- The groups match `status_group`, so a tile can open the list it counts.
- Branch-limited staff get their branches' numbers. A branch they can't use answers 404.

## Product availability: store-wide or per branch

A product (or one variant) can be switched off **for the whole store** or **only at some
branches**. Both are separate from stock: a stock sync (e.g. GoFrugal) never overwrites
them. A variant sells at a branch only when it's on store-wide, on at that branch, and
has stock there.

### Read it on the product list (for one branch)

```http
GET /vendor/products?q=<search>&stock_location_id=<branch_id>&fields=id,title,status,thumbnail,variants.id,variants.title,variants.sku
→ 200 { "products": [{ "id": "prod_…", "title": "…", "variants": [{
    "id": "variant_…", "title": "100ml", "sku": "SYR-100",
    "branch": { "location_id": "sloc_A", "is_available": false, "on_sale": false }
  }] }], "count": 1, "offset": 0, "limit": 20 }
```

Each variant gets `branch` for that branch: `is_available` = not switched off there,
`on_sale` = also on store-wide (stock is separate). It doesn't filter which products come
back; all the usual list filters still work. Include `variants.id` in `fields`. A branch
of another store or outside the person's branches → 404. This is the call for the app's
product list with an on/off toggle per row.

### Read it for one product across branches (optional)

```http
GET /vendor/products/:id/availability
→ 200 {
  "product_id": "prod_…",
  "variants": [{
    "variant_id": "variant_…", "title": "100ml", "sku": "SYR-100",
    "is_available": true, "unavailable_until": null,
    "branches": [
      { "location_id": "sloc_A", "name": "Branch A", "is_available": false, "unavailable_until": null },
      { "location_id": "sloc_B", "name": "Branch B", "is_available": true,  "unavailable_until": null }
    ]
  }]
}
```

`is_available` / `unavailable_until` at the top are the store-wide switch; `branches`
lists only the branches this person may see. Needs `product:read`.

### Change it

```http
POST /vendor/products/:id/availability
{ "is_available": false, "location_ids": ["sloc_A"] }                    ← off at one branch
{ "is_available": false, "location_ids": ["sloc_A"], "unavailable_until": "2026-12-22T03:30:00Z" }
{ "is_available": true,  "location_ids": ["sloc_A"] }                    ← back on there
{ "is_available": false }                                                ← off everywhere (store-wide)
{ "is_available": false, "variant_ids": ["variant_…"], "location_ids": ["sloc_A"] }
→ 200 { "product_id": "prod_…", "location_ids": ["sloc_A"],
        "variants": [{ "variant_id": "variant_…", "branches": [{ "location_id": "sloc_A", "is_available": false, "unavailable_until": null }] }] }
```

- Without `location_ids` it's store-wide (`"location_ids": null` in the answer, `variants`
  as `{ variant_id, is_available, unavailable_until }`).
- With `unavailable_until` it comes back on sale by itself at that time.
- One variant: `POST /vendor/products/:id/variants/:variant_id/availability`, same body
  (with `location_ids` it answers `{ variant_id, branches: […] }`).
- **Branch-limited staff** must send `location_ids` with their own branches: store-wide
  → 403, another branch → 404 (other branches look like they don't exist).
- 404 for another store's product, a variant not on this product, or a branch not in this
  store. Needs `product:update`.

Shoppers at that branch see the product as out of stock; it can't be added to a cart
served from that branch, and orders are routed to another branch that has it.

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
when nothing matches). Needs `product:read`.

Add `&stock_location_id=<branch>` to also get, per match,
`"branch": { "location_id": "sloc_A", "switched_off": true, "is_available": false }`
(`is_available` = on store-wide and not switched off at that branch).

Typical scan-to-toggle: scan → lookup (with the branch) →
`POST /vendor/products/:id/availability` with the `variant_ids` from the match and
`location_ids: [<branch>]`.
