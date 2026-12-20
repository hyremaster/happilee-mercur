import { AuthenticatedMedusaRequest, MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import SellerModuleService from "../../../modules/seller/service"

/** What a team activity row records. */
export type TeamActivityAction =
  | "invite_sent"
  | "invite_resent"
  | "invite_cancelled"
  | "member_joined"
  | "access_changed"
  | "member_removed"
  | "role_created"
  | "role_updated"
  | "role_deleted"
  | "ownership_transferred"

export type TeamActivityInput = {
  seller_id: string
  action: TeamActivityAction
  /** Who or what it was about: an email or a role name. */
  subject?: string | null
  details?: Record<string, unknown> | null
  /** Who did it, when not the signed-in member (e.g. someone just joining). */
  actor?: { id: string; label: string | null }
}

const sellerService = (scope: MedusaContainer) =>
  scope.resolve<SellerModuleService>(MercurModules.SELLER)

/** "First Last", or the email when no name is set. */
export const memberLabel = (member: {
  email?: string | null
  first_name?: string | null
  last_name?: string | null
}): string => {
  const name = [member.first_name, member.last_name].filter(Boolean).join(" ").trim()
  return name || member.email || ""
}

/** Name or email of a member by id, or null when they can't be found. */
export async function memberLabelById(
  scope: MedusaContainer,
  memberId: string | null | undefined
): Promise<string | null> {
  if (!memberId) {
    return null
  }
  const [member] = await sellerService(scope).listMembers({ id: memberId }, { take: 1 })
  return member ? memberLabel(member) : null
}

/**
 * Add a row to the store's team activity. Never fails the request it
 * belongs to: a log that can't be written is only reported.
 */
export async function recordTeamActivity(
  req: AuthenticatedMedusaRequest,
  input: TeamActivityInput
): Promise<void> {
  const actorId = input.actor?.id ?? req.auth_context?.actor_id ?? null
  try {
    await sellerService(req.scope).createMemberActivities({
      seller_id: input.seller_id,
      actor_member_id: actorId,
      actor_label: input.actor ? input.actor.label : await memberLabelById(req.scope, actorId),
      action: input.action,
      subject_label: input.subject ?? null,
      details: input.details ?? null,
    })
  } catch (error) {
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`[team-activity] could not record ${input.action}: ${(error as Error).message}`)
  }
}

const SEEN_EVERY_MS = 5 * 60 * 1000
const lastWrite = new Map<string, number>()

/**
 * Note that a member used a store, at most once every 5 minutes per member and
 * store and per API process. Runs in the background; never slows or fails the
 * request.
 */
export function touchMemberLastSeen(
  scope: MedusaContainer,
  sellerId: string,
  memberId: string | undefined
): void {
  if (!memberId) {
    return
  }
  const key = `${sellerId}:${memberId}`
  const now = Date.now()
  if (now - (lastWrite.get(key) ?? 0) < SEEN_EVERY_MS) {
    return
  }
  lastWrite.set(key, now)
  if (lastWrite.size > 5000) {
    lastWrite.clear()
    lastWrite.set(key, now)
  }
  const knex = scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  knex("seller_member")
    .where({ seller_id: sellerId, member_id: memberId })
    .whereNull("deleted_at")
    .update({ last_seen_at: new Date() })
    .catch((error: Error) => {
      scope
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(`[team-activity] could not update last seen: ${error.message}`)
    })
}
