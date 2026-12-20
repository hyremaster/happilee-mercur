# Vendor mobile app: push notifications

Pushes go through **Firebase Cloud Messaging (FCM)**. The app registers its FCM token
on its device session (see `vendor-mobile-auth.md`); the API sends order
notifications to the right people.

## Register the device

After starting a device session, and whenever Firebase gives the app a new token:

```http
POST /vendor/mobile/sessions/current/push-token
Authorization: Bearer <access_token>
{ "token": "<FCM registration token>" }
→ 200 { "session_id": "mdsess_…", "push": true }
```

Stop pushes to this device (keeps the session):

```http
DELETE /vendor/mobile/sessions/current/push-token
Authorization: Bearer <access_token>
```

Signing out (`DELETE /vendor/mobile/sessions/current`) also stops pushes. A token used
by an older session of the same phone is moved to the new one automatically. Tokens
FCM reports as no longer valid are removed.

## Who gets what

| `data.type` | When | Who |
|---|---|---|
| `order.placed` | A new order for the store | Members whose role can see orders (`order:read`) and who work at the order's branch (or all branches), with "new orders" on |
| `order.cancelled` | An order is cancelled | Same, with "order updates" on; not the person who cancelled it |
| `order.branch_moved` | An order is moved to a branch | Staff of the new branch, with "order updates" on; not the person who moved it |

Every message has `notification.title` / `notification.body` (shown by the OS) and a
`data` payload of strings for deep links:

```json
{
  "type": "order.placed",
  "order_id": "order_…",
  "seller_id": "sel_…",
  "location_id": "sloc_…"
}
```

Open the order with `x-seller-id: <data.seller_id>` (the member may belong to several
stores). `location_id` may be empty for orders not yet at a branch.

**Android channels**: create `orders` (with sound) and `orders_quiet` (no sound) in the
app. **iOS**: messages are grouped by store (`thread-id` = `seller_id`).

## Notification settings (per store)

```http
GET /vendor/mobile/notification-settings
Authorization: Bearer <access_token>
x-seller-id: <seller_id>
→ { "notification_settings": {
      "new_orders": true, "order_updates": true,
      "quiet_hours_start": null, "quiet_hours_end": null, "timezone": "Asia/Kolkata" } }
```

```http
POST /vendor/mobile/notification-settings
{ "new_orders": false }
{ "quiet_hours_start": "22:00", "quiet_hours_end": "07:00" }
{ "quiet_hours_start": null, "quiet_hours_end": null }
```

Only the fields sent change. Quiet hours (24-hour `HH:MM`, may cross midnight) must be
sent together; during them pushes still arrive but without sound (`orders_quiet`).

## Server settings

| Env | Meaning |
|---|---|
| `FCM_SERVICE_ACCOUNT_JSON` | Firebase service account JSON (raw or base64) with `firebase.messaging` access. Without it no pushes are sent. |
| `PUSH_PROVIDER` | `fcm` (default when the account is set), `none`, or `fake` (tests) |
