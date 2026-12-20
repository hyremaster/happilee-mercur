import { IRbacModuleService, RbacRoleDTO } from "@medusajs/types"
import { SELLER_ROLE_PERMISSIONS, SellerRole } from "@mercurjs/types"

type SellerRoleDefinition = {
  id: SellerRole
  name: string
  description: string
}

export const SELLER_ROLES: SellerRoleDefinition[] = [
  {
    id: SellerRole.SELLER_ADMINISTRATION,
    name: "Seller Administration",
    description: "Full access to all seller account features and settings",
  },
  {
    id: SellerRole.INVENTORY_MANAGEMENT,
    name: "Inventory Management",
    description: "Products, stock, prices and categories",
  },
  {
    id: SellerRole.ORDER_MANAGEMENT,
    name: "Order Management",
    description: "Orders, returns and delivery slots",
  },
  {
    id: SellerRole.ACCOUNTING,
    name: "Accounting",
    description: "Refunds, payments and payouts",
  },
  {
    id: SellerRole.SUPPORT,
    name: "Support",
    description: "Look up orders and customers, start returns",
  },
]

/**
 * Creates the built-in seller roles and keeps their permissions equal to
 * `SELLER_ROLE_PERMISSIONS`: Seller Administration is bound to every policy,
 * the others to exactly their listed permissions (extra bindings removed).
 */
export async function ensureSellerDefaultRoles(
  rbacService: IRbacModuleService
): Promise<RbacRoleDTO[]> {
  const roleIds = SELLER_ROLES.map((role) => role.id)

  const existingRoles = await rbacService.listRbacRoles({ id: roleIds })
  const roleById = new Map(existingRoles.map((role) => [role.id, role]))

  const missingRoles = SELLER_ROLES.filter((role) => !roleById.has(role.id))

  if (missingRoles.length) {
    const createdRoles = await rbacService.createRbacRoles(
      missingRoles.map((role) => ({
        id: role.id,
        name: role.name,
        description: role.description,
      }))
    )

    createdRoles.forEach((role) => {
      roleById.set(role.id, role)
    })
  }

  const policies = await rbacService.listRbacPolicies({})
  const existingRolePolicies = await rbacService.listRbacRolePolicies({
    role_id: roleIds,
  })

  const policyByKey = new Map(policies.map((policy) => [policy.key, policy]))
  const existingBindings = new Set(
    existingRolePolicies.map(
      (rolePolicy) => `${rolePolicy.role_id}:${rolePolicy.policy_id}`
    )
  )

  const rolePoliciesToCreate: { role_id: string; policy_id: string }[] = []
  const rolePoliciesToDelete: string[] = []

  for (const roleDefinition of SELLER_ROLES) {
    const role = roleById.get(roleDefinition.id)

    if (!role) {
      continue
    }

    const permissions = SELLER_ROLE_PERMISSIONS[roleDefinition.id]
    const targetPolicies =
      permissions === "*"
        ? policies
        : permissions
            .map((key) => policyByKey.get(key))
            .filter((policy): policy is NonNullable<typeof policy> => !!policy)

    for (const policy of targetPolicies) {
      const bindingKey = `${role.id}:${policy.id}`

      if (existingBindings.has(bindingKey)) {
        continue
      }

      existingBindings.add(bindingKey)
      rolePoliciesToCreate.push({
        role_id: role.id,
        policy_id: policy.id,
      })
    }

    if (permissions !== "*") {
      const targetIds = new Set(targetPolicies.map((policy) => policy.id))
      for (const rolePolicy of existingRolePolicies) {
        if (rolePolicy.role_id === role.id && !targetIds.has(rolePolicy.policy_id)) {
          rolePoliciesToDelete.push(rolePolicy.id)
        }
      }
    }
  }

  if (rolePoliciesToCreate.length) {
    await rbacService.createRbacRolePolicies(rolePoliciesToCreate)
  }

  if (rolePoliciesToDelete.length) {
    await rbacService.deleteRbacRolePolicies(rolePoliciesToDelete)
  }

  return SELLER_ROLES.map((role) => roleById.get(role.id)).filter(
    (role): role is RbacRoleDTO => !!role
  )
}
