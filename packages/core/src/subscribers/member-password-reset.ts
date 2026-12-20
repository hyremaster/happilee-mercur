import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { AuthWorkflowEvents, ContainerRegistrationKeys } from "@medusajs/framework/utils"

import {
  memberResetPasswordUrl,
  sendMemberPasswordResetEmailWorkflow,
} from "../workflows/member-session/password-reset"

type PasswordReset = {
  entity_id: string
  actor_type: string
  token: string
  metadata?: Record<string, unknown>
}

/**
 * Store staff asked to reset their password (POST /auth/member/emailpass/reset-password):
 * email them the link. Logs never include the address or the token.
 */
export default async function memberPasswordResetHandler({
  event: { data },
  container,
}: SubscriberArgs<PasswordReset>) {
  if (data.actor_type !== "member") {
    return
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const resetUrl = memberResetPasswordUrl(data.token, data.metadata?.client)
  if (!resetUrl) {
    logger.warn(
      "[password-reset] No reset page address (MEMBER_RESET_PASSWORD_URL or MERCUR_VENDOR_URL); reset email not sent."
    )
    return
  }
  try {
    await sendMemberPasswordResetEmailWorkflow(container).run({
      input: { email: data.entity_id, reset_url: resetUrl },
    })
  } catch (error) {
    logger.warn(
      `[password-reset] Reset email not sent (is an email notification provider set up?): ${
        (error as Error).message
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: AuthWorkflowEvents.PASSWORD_RESET,
}
