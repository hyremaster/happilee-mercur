import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"

import { MemberInviteWorkflowEvents, SellerMemberWorkflowEvents } from "../../events"
import { createMemberInvitesStep, updateSellerMembersStep } from "../../seller/steps"
import { removeSellerMemberWorkflow } from "../../seller/workflows/remove-seller-member"
import { MemberGrantActor, validateMemberGrantStep } from "../steps/validate-member-grant"

export type UpdateSellerMemberAccessWorkflowInput = {
  seller_id: string
  actor: MemberGrantActor
  seller_member_id: string
  role_id?: string
  location_access?: "all" | "selected"
  location_ids?: string[] | null
}

/** Change a store member's role and/or branches. */
export const updateSellerMemberAccessWorkflow = createWorkflow(
  "update-seller-member-access",
  function (input: UpdateSellerMemberAccessWorkflowInput) {
    const validated = validateMemberGrantStep(
      transform({ input }, ({ input }) => ({
        seller_id: input.seller_id,
        actor: input.actor,
        target_seller_member_id: input.seller_member_id,
        role_id: input.role_id,
        location_access: input.location_access,
        location_ids: input.location_ids,
      }))
    )

    updateSellerMembersStep(
      transform({ input, validated }, ({ input, validated }) => {
        const update: Record<string, unknown> = {}
        if (validated.role_id !== undefined) {
          update.role_id = validated.role_id
        }
        if (validated.location_access !== undefined) {
          update.location_access = validated.location_access
          update.location_ids = validated.location_ids ?? null
        }
        return { selector: { id: input.seller_member_id, seller_id: input.seller_id }, update }
      })
    )

    emitEventStep({
      eventName: SellerMemberWorkflowEvents.UPDATED,
      data: { seller_member_id: input.seller_member_id },
    })

    return new WorkflowResponse(input.seller_member_id)
  }
)

export type InviteSellerMemberWorkflowInput = {
  seller_id: string
  actor: MemberGrantActor
  email: string
  role_id: string
  location_access?: "all" | "selected"
  location_ids?: string[] | null
}

/** Invite someone with a role and branches the inviter is allowed to give. */
export const inviteSellerMemberWorkflow = createWorkflow(
  "invite-seller-member",
  function (input: InviteSellerMemberWorkflowInput) {
    const validated = validateMemberGrantStep(
      transform({ input }, ({ input }) => ({
        seller_id: input.seller_id,
        actor: input.actor,
        role_id: input.role_id,
        location_access: input.location_access ?? "all",
        location_ids: input.location_ids,
      }))
    )

    const invites = createMemberInvitesStep(
      transform({ input, validated }, ({ input, validated }) => [
        {
          seller_id: input.seller_id,
          email: input.email,
          role_id: input.role_id,
          location_access: validated.location_access ?? "all",
          location_ids: validated.location_ids ?? null,
        },
      ])
    )

    emitEventStep({
      eventName: MemberInviteWorkflowEvents.CREATED,
      data: transform({ invites }, ({ invites }) =>
        invites.map((inv) => ({ id: inv.id, token: inv.token, expires_at: inv.expires_at }))
      ),
    })

    return new WorkflowResponse(transform({ invites }, ({ invites }) => invites[0]))
  }
)

export type RemoveSellerMemberAccessWorkflowInput = {
  seller_id: string
  actor: MemberGrantActor
  seller_member_id: string
}

/** Remove a store member, only if they are within the remover's own access. */
export const removeSellerMemberAccessWorkflow = createWorkflow(
  "remove-seller-member-access",
  function (input: RemoveSellerMemberAccessWorkflowInput) {
    validateMemberGrantStep(
      transform({ input }, ({ input }) => ({
        seller_id: input.seller_id,
        actor: input.actor,
        target_seller_member_id: input.seller_member_id,
        removing: true,
      }))
    )

    removeSellerMemberWorkflow.runAsStep({
      input: transform({ input }, ({ input }) => ({
        seller_id: input.seller_id,
        seller_member_id: input.seller_member_id,
      })),
    })

    return new WorkflowResponse(input.seller_member_id)
  }
)
