import { AuthenticatedMedusaRequest } from "@medusajs/framework"
import { MercurModules } from "@mercurjs/types"

import SellerModuleService from "../../../modules/seller/service"
import {
  isPermissionSubset,
  MemberAccess,
  SellerRoleView,
} from "../../../modules/seller/utils/seller-roles"

export type VendorRoleResponse = SellerRoleView & {
  member_count: number
  /** The signed-in user may give this role to someone. */
  assignable: boolean
  /** The signed-in user may change or delete this role. */
  editable: boolean
}

export async function withRoleFlags(
  req: AuthenticatedMedusaRequest,
  actor: MemberAccess,
  roles: SellerRoleView[]
): Promise<VendorRoleResponse[]> {
  const sellerService = req.scope.resolve<SellerModuleService>(MercurModules.SELLER)
  const members = await sellerService.listSellerMembers({ seller_id: actor.seller_id })
  const canManage = actor.permissions.includes("seller_member:update")
  return roles.map((role) => {
    const within = actor.is_owner || isPermissionSubset(role.permissions, actor.permissions)
    return {
      ...role,
      member_count: members.filter((member) => member.role_id === role.id).length,
      assignable: within,
      editable: !role.is_system && canManage && within,
    }
  })
}
