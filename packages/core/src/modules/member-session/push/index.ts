import { FcmPushProvider, readServiceAccount } from "./fcm"
import { PushMessage, PushProvider, PushResult } from "./types"

export * from "./types"

/** Messages the fake provider "sent" (PUSH_PROVIDER=fake, for tests). */
export const fakePushOutbox: PushMessage[] = []

class FakePushProvider implements PushProvider {
  readonly name = "fake"
  async send(messages: PushMessage[]): Promise<PushResult[]> {
    fakePushOutbox.push(...messages)
    return messages.map((m) => ({ token: m.token, ok: true, dead: m.token.startsWith("dead-") }))
  }
}

let cached: { key: string; provider: PushProvider | null } | null = null

/**
 * PUSH_PROVIDER: "fcm" (needs FCM_SERVICE_ACCOUNT_JSON), "fake", or "none".
 * Default: fcm when the service account is set, else none (pushes skipped).
 */
export const getPushProvider = (): PushProvider | null => {
  const kind = (process.env.PUSH_PROVIDER ?? "").trim().toLowerCase()
  const raw = process.env.FCM_SERVICE_ACCOUNT_JSON
  const key = `${kind}:${raw ? raw.length : 0}`
  if (cached?.key === key) {
    return cached.provider
  }
  let provider: PushProvider | null = null
  if (kind === "fake") {
    provider = new FakePushProvider()
  } else if (kind !== "none") {
    const account = readServiceAccount(raw)
    provider = account ? new FcmPushProvider(account) : null
  }
  cached = { key, provider }
  return provider
}
