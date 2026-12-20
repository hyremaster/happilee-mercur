import { afterEach, describe, expect, it } from "bun:test"
import { generateKeyPairSync } from "crypto"

import { FcmPushProvider, readServiceAccount } from "../fcm"

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
const account = {
  project_id: "demo-project",
  client_email: "push@demo-project.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
}

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

describe("FCM push provider", () => {
  it("reads the service account raw or base64", () => {
    const json = JSON.stringify(account)
    expect(readServiceAccount(json)?.project_id).toBe("demo-project")
    expect(readServiceAccount(Buffer.from(json).toString("base64"))?.client_email).toBe(account.client_email)
    expect(readServiceAccount("{}")).toBeNull()
    expect(readServiceAccount(undefined)).toBeNull()
  })

  it("gets a Google token once, sends v1 messages, and spots dead tokens", async () => {
    const calls: { url: string; body: string }[] = []
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      const body = String(init?.body ?? "")
      calls.push({ url, body })
      if (url.includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "google-token", expires_in: 3600 }))
      }
      if (body.includes("dead-token")) {
        return new Response(
          JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }),
          { status: 404 }
        )
      }
      return new Response(JSON.stringify({ name: "projects/demo-project/messages/1" }))
    }) as typeof fetch

    const provider = new FcmPushProvider(account)
    const results = await provider.send([
      { token: "live-token", title: "New order #12", body: "2 items", data: { order_id: "order_1", seller_id: "sel_1" } },
      { token: "dead-token", title: "New order #12", body: "2 items", data: { order_id: "order_1" }, silent: true },
    ])
    await provider.send([{ token: "live-token", title: "t", body: "b", data: {} }])

    expect(results).toEqual([
      { token: "live-token", ok: true },
      { token: "dead-token", ok: false, dead: true, error: "UNREGISTERED" },
    ])
    expect(calls.filter((c) => c.url.includes("oauth2")).length).toBe(1)

    const sent = calls.find((c) => c.url.endsWith("/v1/projects/demo-project/messages:send") && c.body.includes("live-token"))
    const payload = JSON.parse(sent!.body)
    expect(payload.message.notification).toEqual({ title: "New order #12", body: "2 items" })
    expect(payload.message.data).toEqual({ order_id: "order_1", seller_id: "sel_1" })
    expect(payload.message.android.notification).toEqual({ channel_id: "orders", default_sound: true })
    expect(payload.message.apns.payload.aps.sound).toBe("default")

    const quiet = JSON.parse(calls.find((c) => c.body.includes("dead-token"))!.body)
    expect(quiet.message.android.notification).toEqual({ channel_id: "orders_quiet" })
    expect(quiet.message.apns.payload.aps.sound).toBeUndefined()
  })
})
