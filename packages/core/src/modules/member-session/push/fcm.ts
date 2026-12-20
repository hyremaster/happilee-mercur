import jwt from "jsonwebtoken"

import { PushMessage, PushProvider, PushResult } from "./types"

type ServiceAccount = { project_id: string; client_email: string; private_key: string }

const TOKEN_URL = "https://oauth2.googleapis.com/token"
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging"

/** FCM_SERVICE_ACCOUNT_JSON: the service account JSON, raw or base64. */
export const readServiceAccount = (raw: string | undefined): ServiceAccount | null => {
  if (!raw?.trim()) {
    return null
  }
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")
  try {
    const parsed = JSON.parse(text) as Partial<ServiceAccount>
    if (parsed.project_id && parsed.client_email && parsed.private_key) {
      return parsed as ServiceAccount
    }
  } catch {
    // fall through
  }
  return null
}

/**
 * Firebase Cloud Messaging over the HTTP v1 API, without the Admin SDK: a
 * service-account JWT buys a Google access token (cached until shortly
 * before it expires), then one request per device token.
 */
export class FcmPushProvider implements PushProvider {
  readonly name = "fcm"
  private accessToken: { value: string; expiresAt: number } | null = null

  constructor(private readonly account: ServiceAccount) {}

  private async googleToken(): Promise<string> {
    const now = Date.now()
    if (this.accessToken && this.accessToken.expiresAt > now + 60_000) {
      return this.accessToken.value
    }
    const issuedAt = Math.floor(now / 1000)
    const assertion = jwt.sign(
      { iss: this.account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: issuedAt, exp: issuedAt + 3600 },
      this.account.private_key,
      { algorithm: "RS256" }
    )
    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
    })
    if (!response.ok) {
      throw new Error(`Google token request failed (${response.status})`)
    }
    const body = (await response.json()) as { access_token: string; expires_in: number }
    this.accessToken = { value: body.access_token, expiresAt: now + body.expires_in * 1000 }
    return body.access_token
  }

  private payload(message: PushMessage) {
    return {
      message: {
        token: message.token,
        notification: { title: message.title, body: message.body },
        data: message.data,
        android: {
          priority: "HIGH",
          notification: {
            channel_id: message.silent ? "orders_quiet" : "orders",
            ...(message.silent ? {} : { default_sound: true }),
          },
        },
        apns: {
          headers: { "apns-priority": "10" },
          payload: {
            aps: {
              ...(message.silent ? {} : { sound: "default" }),
              "thread-id": message.data.seller_id ?? "orders",
            },
          },
        },
      },
    }
  }

  async send(messages: PushMessage[]): Promise<PushResult[]> {
    if (!messages.length) {
      return []
    }
    const token = await this.googleToken()
    const url = `https://fcm.googleapis.com/v1/projects/${this.account.project_id}/messages:send`
    return Promise.all(
      messages.map(async (message): Promise<PushResult> => {
        try {
          const response = await fetch(url, {
            method: "POST",
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify(this.payload(message)),
          })
          if (response.ok) {
            return { token: message.token, ok: true }
          }
          const error = (await response.json().catch(() => ({}))) as {
            error?: { status?: string; details?: { errorCode?: string }[] }
          }
          const code = error.error?.details?.find((d) => d.errorCode)?.errorCode ?? error.error?.status
          const dead =
            code === "UNREGISTERED" ||
            (response.status === 400 && code === "INVALID_ARGUMENT") ||
            response.status === 404
          return { token: message.token, ok: false, dead, error: code ?? String(response.status) }
        } catch (e) {
          return { token: message.token, ok: false, error: (e as Error).message }
        }
      })
    )
  }
}
