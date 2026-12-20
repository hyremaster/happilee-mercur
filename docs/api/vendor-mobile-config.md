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
  "password_reset": { "available": false },
  "session": { "create_path": "/vendor/mobile/sessions", "refresh_path": "/vendor/mobile/sessions/refresh" }
}
```

Build the sign-in screen from `methods`, in order. Every method's `sign_in` call returns a
sign-in token, which the app trades for a device session at `session.create_path`
(see `vendor-mobile-auth.md`). Later methods (`type` `otp`, `oauth` or `sso`) will follow
the same pattern, so ignore any `type` the app doesn't support yet rather than failing.

Hide "Forgot password?" while `password_reset.available` is `false`.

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
| `MEMBER_PASSWORD_RESET_ENABLED` | `true` once password reset works for staff. Default off. |
| `MOBILE_MIN_VERSION_IOS` / `_ANDROID` | Oldest version allowed to run. |
| `MOBILE_LATEST_VERSION_IOS` / `_ANDROID` | Newest released version. |
| `MOBILE_STORE_URL_IOS` / `_ANDROID` | App store links. |
| `MOBILE_SUPPORT_EMAIL`, `MOBILE_SUPPORT_PHONE` | Support contact shown in the app. |
| `MOBILE_FEATURES` | JSON (`{"products": true}`) or list (`products,!stock_edit`). |
