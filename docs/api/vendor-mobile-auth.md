# Vendor mobile app: sign-in and device sessions

How the vendor mobile app signs in and stays signed in. All other vendor endpoints
are the same ones the web panel uses.

## Flow

1. **Sign in** (email + password):

   ```http
   POST /auth/member/emailpass
   { "email": "staff@example.com", "password": "…" }
   → 200 { "token": "<sign-in token>" }
   ```

   Wrong credentials: 401. Too many attempts: 429 with `Retry-After` (10 per 15 min
   per email + IP, 50 per 15 min per IP).

2. **Start a device session** with that token, within 10 minutes:

   ```http
   POST /vendor/mobile/sessions
   Authorization: Bearer <sign-in token>
   { "device_name": "Counter phone", "platform": "android", "app_version": "1.0.0" }
   → 201 {
       "session_id": "mdsess_…",
       "access_token": "<jwt>",
       "access_token_expires_at": "2026-12-20T10:15:00.000Z",
       "refresh_token": "mdsess_….<secret>",
       "refresh_token_expires_at": "2027-02-18T10:00:00.000Z"
     }
   ```

   `platform`: `ios` | `android` | `web` | `other`. All body fields optional.
   Store the refresh token in secure storage (Keychain / Keystore). Never log it.

3. **Call vendor endpoints** with the access token and the selected store:

   ```http
   GET /vendor/members/me
   Authorization: Bearer <access_token>
   x-seller-id: <seller_id>
   ```

   `GET /vendor/sellers` lists the person's stores. `GET /vendor/members/me` returns
   `access.permissions` (`resource:operation` keys), `access.location_access` /
   `access.location_ids` (branches) and `access.features`: hide what isn't allowed.

4. **Refresh** shortly before `access_token_expires_at` (15 min), or after a 401:

   ```http
   POST /vendor/mobile/sessions/refresh
   { "refresh_token": "mdsess_….<secret>" }
   → 200 { same shape as step 2, with a NEW refresh_token }
   ```

   The refresh token **rotates**: always keep the newest one. Sending an old one ends
   the session (treated as theft). Refresh at most once at a time per device.

5. **Sign out**:

   ```http
   DELETE /vendor/mobile/sessions/current
   Authorization: Bearer <access_token>
   ```

## Other endpoints

- `GET /vendor/mobile/sessions` (access token): the person's signed-in devices,
  `current: true` on this one.
- `DELETE /vendor/mobile/sessions/:id` (access token): sign out another of the person's
  devices.

## When to send the user back to sign-in

Refresh answers **401** when the session can't continue: signed out, expired (60 days
without use, 180 days at most), password changed, removed from every store, or an old
refresh token was reused. Any vendor call with a revoked session's access token also
answers 401.

| Status | Meaning |
|---|---|
| 401 | Sign in again (or refresh, if only the access token expired) |
| 403 | The role doesn't allow this action |
| 404 | Not found, another branch's record, or a feature this store doesn't have |
| 429 | Too many attempts; wait `Retry-After` seconds |

## Server settings

| Env | Default |
|---|---|
| `MOBILE_ACCESS_TOKEN_TTL_SECONDS` | 900 |
| `MOBILE_REFRESH_TOKEN_TTL_DAYS` | 60 (sliding) |
| `MOBILE_SESSION_MAX_DAYS` | 180 |
| `MOBILE_LOGIN_MAX_AGE_SECONDS` | 600 |

Other sign-in methods later (phone OTP, Google/Apple, SSO) will also end in a sign-in
token, exchanged the same way in step 2.
