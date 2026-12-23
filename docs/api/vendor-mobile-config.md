# Vendor mobile app: sign-in options and app config

Two public endpoints the app reads **before signing in** (no token, no `x-seller-id`).
Both are cached for 5 minutes (`Cache-Control: public, max-age=300`).

## Sign-in options

```http
GET /vendor/auth/methods
→ 200
{
  "methods": [
    {
      "id": "emailpass",
      "type": "password",
      "label": "Email and password",
      "sign_in": { "method": "POST", "path": "/auth/member/emailpass", "fields": ["email", "password"] }
    }
  ],
  "password_reset": {
    "available": false,
    "request": { "method": "POST", "path": "/auth/member/emailpass/reset-password", "fields": ["identifier"], "metadata": { "client": "mobile" } },
    "update": { "method": "POST", "path": "/auth/member/emailpass/update", "fields": ["password"], "auth": "Bearer <token from the reset link>" },
    "link_minutes": 15
  },
  "session": { "create_path": "/vendor/mobile/sessions", "refresh_path": "/vendor/mobile/sessions/refresh" }
}
```

Build the sign-in screen from `methods`, in order. Every method's `sign_in` call returns a
sign-in token, which the app trades for a device session at `session.create_path`
(see `vendor-mobile-auth.md`). Later methods (`type` `otp`, `oauth` or `sso`) will follow
the same pattern, so ignore any `type` the app doesn't support yet rather than failing.

Hide "Forgot password?" while `password_reset.available` is `false` (it turns on once
email is set up on the server).

## Password reset

1. Ask for the email:

   ```http
   POST /auth/member/emailpass/reset-password
   { "identifier": "staff@example.com", "metadata": { "client": "mobile" } }
   → 201 (always, whether or not the address exists)
   ```

   With `client: "mobile"` the link points at the app's reset address
   (`MEMBER_RESET_PASSWORD_URL_MOBILE`, e.g. an app link) when the server has one, else
   the vendor panel's reset page. 3 requests per address per 15 minutes (then 429).

2. The email links to `<reset page>?token=<token>`. The link works **once**, for
   **15 minutes**. Read `token` from the link and send the new password:

   ```http
   POST /auth/member/emailpass/update
   Authorization: Bearer <token>
   { "password": "<new password>" }
   → 200 { "success": true }
   → 401 "This reset link was already used. Ask for a new one." / "Invalid token" (expired)
   ```

3. The reset signs the person out of the app on **every phone** (refresh answers 401
   "Sign in again."). Send them to the sign-in screen.

## Profile screen

```
GET /vendor/mobile/profile        (Bearer token + x-seller-id)
```

```json
{
  "profile": {
    "id": "mem_…",
    "name": "Asha K",
    "email": "asha@example.com",
    "role": "Order management",
    "is_owner": false,
    "store": {
      "id": "sel_…",
      "name": "Sample Store",
      "organisation_name": "Sample Stores Private Limited",
      "email": "store@example.com",
      "phone": "+91 90000 00000",
      "logo": null
    },
    "all_branches": false,
    "branches": [{ "id": "sloc_…", "name": "Main Street" }]
  }
}
```

- Any member of the store may read it, whatever their role.
- `name`, `role`, `organisation_name`, `phone` and `logo` can be null: hide the row.
- `phone` is the store's. We don't keep a phone number per person.
- `organisation_name` is the "corporate name" under Settings → Store in the vendor panel.

## App config

```http
GET /vendor/mobile/config?platform=android&app_version=1.3.0
→ 200
{
  "api_version": 1,
  "versions": {
    "ios":     { "minimum": null,    "latest": null,    "store_url": null },
    "android": { "minimum": "1.2.0", "latest": "1.4.0", "store_url": "https://play.google.com/…" }
  },
  "support": { "email": "support@example.com", "phone": null },
  "features": { "products": true, "stock_edit": false },
  "update": "recommended"
}
```

- `platform` (`ios` | `android`) and `app_version` (`1`, `1.2` or `1.2.3`) are optional. With
  both, `update` says what to do:
  - `required`: older than `minimum`; block the app and send the user to `store_url`.
  - `recommended`: older than `latest`; show a dismissible prompt.
  - `none`: up to date. Without both parameters `update` is `null`.
- `features`: switches for screens; treat a missing key as the app's own default.
- `api_version`: bumped only on breaking API changes.
- Bad `platform` or `app_version` → 400.

Call it on launch and when the app returns to the foreground.

## Server settings

| Env | Meaning |
|---|---|
| `VENDOR_AUTH_METHODS` | Comma list of method ids to offer. Default `emailpass`; unknown ids are ignored. |
| `MEMBER_PASSWORD_RESET_ENABLED` | `true` once reset emails can be delivered (an email notification provider is set up). Default off. |
| `MEMBER_RESET_PASSWORD_URL` | Reset page that takes `?token=`. Default: `MERCUR_VENDOR_URL` + `/reset-password`. |
| `MEMBER_RESET_PASSWORD_URL_MOBILE` | Reset address for requests from the app (`metadata.client = "mobile"`). Optional. |
| `MOBILE_MIN_VERSION_IOS` / `_ANDROID` | Oldest version allowed to run. |
| `MOBILE_LATEST_VERSION_IOS` / `_ANDROID` | Newest released version. |
| `MOBILE_STORE_URL_IOS` / `_ANDROID` | App store links. |
| `MOBILE_SUPPORT_EMAIL`, `MOBILE_SUPPORT_PHONE` | Support contact shown in the app. |
| `MOBILE_FEATURES` | JSON (`{"products": true}`) or list (`products,!stock_edit`). |
