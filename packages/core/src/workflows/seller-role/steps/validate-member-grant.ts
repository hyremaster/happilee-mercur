import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import {
  enabledPermissionKeys,
  getSellerMemberAccess,
  isPermissionSubset,
  isRoleOfSeller,
  listSellerLocationIds,
  MemberAccess,
  resolveSellerFeatures,
  rolePermissionKeys,
} from "../../../modules/seller/utils/seller-roles"

/** The member giving access, as `getMemberAccess` resolved them. */
export type MemberGrantActor = Pick<
  MemberAccess,
  "seller_member_id" | "is_owner" | "permissions" | "location_access" | "location_ids"
>

export type ValidateMemberGrantInput = {
  seller_id: string
  actor: MemberGrantActor
  /** The seller_member being changed or removed; absent for an invite. */
  target_seller_member_id?: string
  role_id?: string
  location_access?: "all" | "selected"
  location_ids?: string[] | null
  removing?: boolean
}

export type ValidatedMemberGrant = {
  role_id: string | undefined
  location_access: "all" | "selected" | undefined
  location_ids: string[] | null | undefined
}

const notAllowed = (message: string) =>
  new MedusaError(MedusaError.Types.NOT_ALLOWED, message)

const actorHasAllBranches = (actor: MemberGrantActor) =>
  actor.is_owner || actor.location_access === "all"

/**
 * Who may give whom which role and branches:
 * - the owner can't be changed or removed, and nobody changes their own access;
 * - a non-owner only touches people whose role and branches are within their
 *   own, and only gives roles and branches they have themselves;
 * - roles must be built-in or the store's own; branches must be the store's.
 */
export const validateMemberGrantStep = createStep(
  "validate-member-grant",
  async (input: ValidateMemberGrantInput, { container }) => {
    const { seller_id: sellerId, actor } = input
    const features = await resolveSellerFeatures(container, sellerId)
    const enabled = new Set(enabledPermissionKeys(features))
    const effective = async (roleId: string) =>
      (await rolePermissionKeys(container, roleId)).filter((key) => enabled.has(key))

    if (input.target_seller_member_id) {
      const target = await getSellerMemberAccess(container, sellerId, input.target_seller_member_id)
      if (!target) {
        throw new MedusaError(MedusaError.Types.NOT_FOUND, "User not found in this store.")
      }
      if (target.is_owner) {
        throw notAllowed("The store owner always has full access.")
      }
      if (target.seller_member_id === actor.seller_member_id) {
        throw notAllowed("You can't change your own access.")
      }
      if (!actor.is_owner) {
        if (target.role_id && !isPermissionSubset(await effective(target.role_id), actor.permissions)) {
          throw notAllowed("This user has permissions you don't have.")
        }
        if (!actorHasAllBranches(actor)) {
          if (target.location_access === "all") {
            throw notAllowed("This user works at all branches. Ask an admin with access to all branches.")
          }
          if (target.location_ids.some((id) => !actor.location_ids.includes(id))) {
            throw notAllowed("This user also works at branches outside yours.")
          }
        }
      }
    }

    if (input.removing) {
      return new StepResponse<ValidatedMemberGrant>({
        role_id: undefined,
        location_access: undefined,
        location_ids: undefined,
      })
    }

    if (input.role_id !== undefined) {
      if (!(await isRoleOfSeller(container, sellerId, input.role_id))) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unknown role.")
      }
      if (!actor.is_owner && !isPermissionSubset(await effective(input.role_id), actor.permissions)) {
        throw notAllowed("You can only give roles whose permissions you have yourself.")
      }
    }

    let locationIds: string[] | null | undefined = undefined
    if (input.location_access !== undefined) {
      if (input.location_access === "all") {
        if (!actorHasAllBranches(actor)) {
          throw notAllowed("Only people with access to all branches can give it.")
        }
        locationIds = null
      } else {
        const ids = Array.from(new Set(input.location_ids ?? []))
        if (!ids.length) {
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            "Pick at least one branch, or give access to all branches."
          )
        }
        const storeLocations = new Set(await listSellerLocationIds(container, sellerId))
        if (ids.some((id) => !storeLocations.has(id))) {
          throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unknown branch.")
        }
        if (!actorHasAllBranches(actor) && ids.some((id) => !actor.location_ids.includes(id))) {
          throw notAllowed("You can only give access to your own branches.")
        }
        locationIds = ids
      }
    }

    return new StepResponse<ValidatedMemberGrant>({
      role_id: input.role_id,
      location_access: input.location_access,
      location_ids: locationIds,
    })
  }
)
