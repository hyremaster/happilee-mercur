import { describe, expect, it } from "bun:test"
import { IntegrationFieldDefinition } from "@mercurjs/types"

import { assertSecretsFollowAddress } from "../fields"

const fields: IntegrationFieldDefinition[] = [
  { key: "base_url", label: "API base URL", type: "url", required: true },
  { key: "api_key", label: "API key", type: "secret", required: true },
]
const stored = {
  credentials: { base_url: "https://pos.example.com/HQ/", api_key: "saved-key" },
  settings: {},
}
const check = (incoming: Record<string, string>) =>
  assertSecretsFollowAddress(fields, [], incoming, stored, {
    credentials: { ...stored.credentials, ...incoming },
    settings: {},
  })

describe("saved secrets follow their address", () => {
  it("refuses a new address with the saved key, omitted or masked", () => {
    expect(() => check({ base_url: "https://other.example.com/HQ/" })).toThrow(/Re-enter API key/)
    expect(() => check({ base_url: "https://other.example.com/HQ/", api_key: "••••-key" })).toThrow(/Re-enter/)
    expect(() => check({ base_url: "https://other.example.com/HQ/", api_key: "" })).toThrow(/Re-enter/)
  })

  it("allows a new address with the key typed again", () => {
    expect(() => check({ base_url: "https://other.example.com/HQ/", api_key: "new-key" })).not.toThrow()
  })

  it("treats case and trailing slashes as the same address", () => {
    expect(() => check({ base_url: "HTTPS://POS.example.com/HQ", api_key: "••••-key" })).not.toThrow()
    expect(() => check({})).not.toThrow()
  })
})
