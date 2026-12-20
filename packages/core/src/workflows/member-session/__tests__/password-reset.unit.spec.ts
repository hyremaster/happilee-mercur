import { afterEach, describe, expect, it } from "bun:test"

import { buildMemberResetPasswordHtml, memberResetPasswordUrl } from "../password-reset"

const saved = { ...process.env }
afterEach(() => {
  process.env = { ...saved }
})

describe("member password reset link", () => {
  it("uses the vendor panel by default", () => {
    delete process.env.MEMBER_RESET_PASSWORD_URL
    process.env.MERCUR_VENDOR_URL = "https://vendor.example.com/"
    expect(memberResetPasswordUrl("abc.def")).toBe("https://vendor.example.com/reset-password?token=abc.def")
  })

  it("uses the configured pages, mobile only when asked", () => {
    process.env.MEMBER_RESET_PASSWORD_URL = "https://staff.example.com/reset?lang=en"
    process.env.MEMBER_RESET_PASSWORD_URL_MOBILE = "https://app.example.com/reset"
    expect(memberResetPasswordUrl("t1")).toBe("https://staff.example.com/reset?lang=en&token=t1")
    expect(memberResetPasswordUrl("t1", "mobile")).toBe("https://app.example.com/reset?token=t1")
    expect(memberResetPasswordUrl("t1", "https://evil.example.com")).toBe(
      "https://staff.example.com/reset?lang=en&token=t1"
    )
  })

  it("gives no link without an address", () => {
    delete process.env.MEMBER_RESET_PASSWORD_URL
    delete process.env.MERCUR_VENDOR_URL
    expect(memberResetPasswordUrl("t1")).toBeNull()
  })

  it("escapes the email in the message", () => {
    expect(buildMemberResetPasswordHtml("<b>x</b>@example.com", "https://a.example.com/?token=1")).toContain(
      "&lt;b&gt;x&lt;/b&gt;@example.com"
    )
  })
})
