# Vendor mobile app: API reference

The store staff app (orders and products) talks to the same vendor API as the vendor
panel. Roles, store-type features and branch limits apply exactly as in the panel.

| Topic | Doc |
|---|---|
| Sign-in options, app config, password reset | [vendor-mobile-config.md](vendor-mobile-config.md) |
| Device sessions: sign in, refresh, sign out | [vendor-mobile-auth.md](vendor-mobile-auth.md) |
| Push notifications (FCM) and settings | [vendor-mobile-push.md](vendor-mobile-push.md) |
| Compact order list, product availability, barcode lookup | [vendor-mobile-orders-products.md](vendor-mobile-orders-products.md) |
| Postman collection | [`postman/vendor-mobile-app.json`](../../postman/vendor-mobile-app.json) + [`postman/vendor-mobile-app.environment.example.json`](../../postman/vendor-mobile-app.environment.example.json) |

## The app's flow

1. **Launch**: `GET /vendor/mobile/config?platform=&app_version=` (force or suggest an
   update) and `GET /vendor/auth/methods` (which sign-in buttons to show).
2. **Sign in**: `POST /auth/member/emailpass` → sign-in token → within 10 minutes
   `POST /vendor/mobile/sessions` → access token (15 min) + refresh token (60 days).
   Refresh with `POST /vendor/mobile/sessions/refresh`; each refresh token works once.
3. **Pick a store**: `GET /vendor/sellers` lists the stores the person works for. Send
   the chosen one as `x-seller-id` on every store request.
   **Pick a branch** (optional): `GET /vendor/stock-locations` lists the branches of that
   store the person may use. See [Store and branch](#store-and-branch).
4. **What they may do**: `GET /vendor/members/me` → `access.permissions` (hide buttons
   the role can't use), `access.location_access` / `location_ids` (their branches),
   `access.features` (what the store type has switched on).
   For the profile screen use `GET /vendor/mobile/profile`.
5. **Push**: `POST /vendor/mobile/sessions/current/push-token` with the FCM token.
6. **Work**: orders and products below.

## Headers

| Header | When |
|---|---|
| `Authorization: Bearer <access_token>` | Every request after sign-in (sign-in token only for `POST /vendor/mobile/sessions`) |
| `x-seller-id: <seller_id>` | Every store request (everything except `/auth/*`, `/vendor/sellers`, `/vendor/mobile/sessions*`, `/vendor/auth/methods`, `/vendor/mobile/config`) |
| `Content-Type: application/json` | Requests with a body |

## Errors

| Status | Meaning | App should |
|---|---|---|
| 400 | Bad input (`message` says what) | Show the message |
| 401 | Token missing, expired or the session ended ("Sign in again.", "Signed out. Sign in again.") | Refresh once; if that fails, go to sign-in |
| 403 | The person's role can't do this | Hide or disable the action |
| 404 | Not found, another store's, not the person's branch, or the store type doesn't have this feature | Show "not available" |
| 429 | Too many attempts (`Retry-After` header, seconds) | Wait and retry |

## Store and branch

```http
GET /vendor/sellers?fields=seller_id,seller.name,seller.handle
Authorization: Bearer <access_token>
```

The person's stores (no `x-seller-id`). Send the chosen `seller_id` as `x-seller-id`
from then on. `POST /vendor/sellers/select` is the web panel's cookie session: the app
uses the header instead.

```http
GET /vendor/stock-locations?fields=id,name,address.city&limit=50
Authorization: Bearer <access_token>
x-seller-id: <seller_id>
```

The store's branches this person may use: every branch for store-wide staff, only their
own for branch-limited staff (`access.location_ids` from `/vendor/members/me` holds the
same set as ids). Skip the picker when there's one.

There is no "select branch" call: the app keeps the choice and passes it as a filter,
e.g. `GET /vendor/orders?view=compact&stock_location_id=<branch_id>`. Without it the
person sees all of their branches; other branches' orders never come back either way.
Products are store-wide.

## Orders

| Action | Request | Permission |
|---|---|---|
| List (phone size) | `GET /vendor/orders?view=compact&status_group=pending&limit=20` | `order:read` |
| List for one branch | `GET /vendor/orders?view=compact&stock_location_id=<branch_id>` | `order:read` |
| Order history (delivered and cancelled) | `GET /vendor/orders?view=compact&status_group=history&limit=20` | `order:read` |
| Orders today and in all | `GET /vendor/mobile/order-summary` | `order:read` |
| Detail | `GET /vendor/orders/:id` | `order:read` |
| Next steps | `GET /vendor/orders/:id/store-status` → `allowed_next` | `order:read` |
| Move to next step | `POST /vendor/orders/:id/store-status` `{ "status": "<one of allowed_next>", "note"?: "…" }` | `order:update` |
| Branches it can go to | `GET /vendor/orders/:id/branch-options` | `order:read` |
| Move to another branch | `POST /vendor/orders/:id/move-branch` `{ "location_id", "reason"?, "allow_short"? }` | `order:move_branch` |
| Mark as paid | `POST /vendor/orders/:id/payment/mark-as-paid` | `order:collect_payment` |
| Cancel | `POST /vendor/orders/:id/cancel` | `order:cancel` |

`status_group`: `pending`, `in_progress`, `completed`, `canceled`, `history` (`completed` and
`canceled` together). Search with `q` (`113` or `#113`). Branch-limited staff only get their
branches' orders, plus read-only access to orders moved away from them.

## Products

| Action | Request | Permission |
|---|---|---|
| List / search | `GET /vendor/products?q=&limit=20&fields=id,title,status,thumbnail,variants.id,variants.title,variants.sku` | `product:read` |
| List with each variant's switch at a branch | `GET /vendor/products?…&stock_location_id=<branch_id>` → `variants[].branch` | `product:read` |
| Scan barcode / SKU | `GET /vendor/mobile/product-lookup?code=&stock_location_id=` | `product:read` |
| One product across branches (optional) | `GET /vendor/products/:id/availability` | `product:read` |
| Whole product on/off sale | `POST /vendor/products/:id/availability` `{ "is_available", "unavailable_until"?, "variant_ids"?, "location_ids"? }` (with `location_ids`: only at those branches) | `product:update` |
| One variant on/off sale | `POST /vendor/products/:id/variants/:variant_id/availability` (same body, `location_ids` optional) | `product:update` |
| Publish / hide | `POST /vendor/products/batch` `{ "update": [{ "id", "status": "published" \| "draft" }] }` | `product:update` |

## Test accounts (dev)

`apps/api/src/scripts/seed-mobile-test-accounts.ts` creates a test store with two
branches, two products (SKUs `MT-PARA-10`, `MT-PARA-15`, `MT-SYRUP-100`; barcodes
`8900000000011`, `8900000000028`; EAN `8900000000035`) and one order at each branch:

| Account | Role | Branches |
|---|---|---|
| `<prefix>-owner@<domain>` | Owner | All |
| `<prefix>-staff@<domain>` | Order management | All |
| `<prefix>-branch@<domain>` | Order management | Test Branch A only |

```bash
MOBILE_TEST_PASSWORD=<at least 12 characters> bunx medusa exec ./src/scripts/seed-mobile-test-accounts.ts
```

The password is never printed or stored in the repo; get it from whoever ran the script.
Prefix/domain: `MOBILE_TEST_EMAIL_PREFIX` (default `mobile-test`) and
`MOBILE_TEST_EMAIL_DOMAIN` (default `example.com`). Running it again changes nothing.
Never run it on production.

## Postman

Import `postman/vendor-mobile-app.json` and the example environment, set `base_url`,
`email` and `password`, then run **2. Sign in → 3. Store**. Later requests pick up
`order_id`, `product_id` and `variant_id` from earlier responses. The collection sends
`x-seller-id` and refreshes the access token by itself; tokens stay in the environment's
current values (not exported) and are never logged.
