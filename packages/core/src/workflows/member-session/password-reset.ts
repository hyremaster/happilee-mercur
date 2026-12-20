import { INotificationModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

/** Minutes a reset link works (Medusa issues the token with a 15 minute expiry). */
export const RESET_LINK_MINUTES = 15

/**
 * Where the reset link points. Only server-set addresses are used, never one
 * from the request, so a reset token can't be sent to someone else's site.
 *
 * - MEMBER_RESET_PASSWORD_URL: page that takes ?token= (default: the vendor
 *   panel's /reset-password at MERCUR_VENDOR_URL).
 * - MEMBER_RESET_PASSWORD_URL_MOBILE: used when the reset was requested with
 *   metadata { client: "mobile" }, e.g. an app link; falls back to the above.
 */
export const memberResetPasswordUrl = (token: string, client?: unknown): string | null => {
  const vendor = process.env.MERCUR_VENDOR_URL?.trim().replace(/\/$/, "")
  const web = process.env.MEMBER_RESET_PASSWORD_URL?.trim() || (vendor ? `${vendor}/reset-password` : "")
  const mobile = process.env.MEMBER_RESET_PASSWORD_URL_MOBILE?.trim()
  const base = client === "mobile" && mobile ? mobile : web
  if (!base) {
    return null
  }
  try {
    const url = new URL(base)
    url.searchParams.set("token", token)
    return url.toString()
  } catch {
    return null
  }
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)

export const buildMemberResetPasswordHtml = (email: string, resetUrl: string) => `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background-color:#f4f4f5;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px;padding:40px;">
          <tr>
            <td style="font-size:20px;font-weight:600;color:#18181b;padding-bottom:16px;">Reset your password</td>
          </tr>
          <tr>
            <td style="font-size:14px;color:#52525b;line-height:1.6;">
              We got a request to reset the password for <strong>${escapeHtml(email)}</strong>.
              The link works once, for ${RESET_LINK_MINUTES} minutes. Resetting signs you out of the mobile app on every phone.
            </td>
          </tr>
          <tr>
            <td style="padding: 24px 0 0;">
              <a href="${escapeHtml(resetUrl)}" style="display:inline-block;background-color:#000;color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px;font-size:14px;font-weight:500;">Choose a new password</a>
            </td>
          </tr>
          <tr>
            <td style="font-size:12px;color:#a1a1aa;padding-top:32px;">
              If you didn't ask for this, ignore this email: your password stays the same.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

export type SendMemberPasswordResetEmailInput = { email: string; reset_url: string }

const sendMemberPasswordResetEmailStep = createStep(
  "send-member-password-reset-email",
  async (input: SendMemberPasswordResetEmailInput, { container }) => {
    const notifications = container.resolve<INotificationModuleService>(Modules.NOTIFICATION)
    const notification = await notifications.createNotifications({
      to: input.email,
      channel: "email",
      template: "memberPasswordReset",
      data: {
        email: input.email,
        reset_url: input.reset_url,
        expires_in_minutes: RESET_LINK_MINUTES,
      },
      content: {
        subject: "Reset your password",
        html: buildMemberResetPasswordHtml(input.email, input.reset_url),
      },
    })
    return new StepResponse({ id: notification?.id ?? null })
  }
)

/** Email a store member their password reset link. */
export const sendMemberPasswordResetEmailWorkflow = createWorkflow(
  "send-member-password-reset-email",
  function (input: SendMemberPasswordResetEmailInput) {
    return new WorkflowResponse(sendMemberPasswordResetEmailStep(input))
  }
)
