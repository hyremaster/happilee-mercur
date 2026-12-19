import { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { IRbacModuleService } from "@medusajs/types"
import {
  expandImpliedVendorPermissions,
  isVendorPermissionKey,
  isVendorResourceEnabled,
  MercurModules,
} from "@mercurjs/types"

import SellerModuleService from "../../../modules/seller/service"
import {
  customRoleName,
  customRoleSellerId,
  isPermissionSubset,
  isSystemSellerRole,
  listSellerCustomRoles,
  resolveSellerFeatures,
  rolePermissionKeys,
  SELLER_CUSTOM_ROLE_KIND,
} from "../../../modules/seller/utils/seller-roles"
import { SELLER_ROLES } from "../../../modules/seller/utils/ensure-seller-default-roles"

/** Who is making the change, as `getMemberAccess` resolved them. */
export type SellerRoleActor = {
  is_owner: boolean
  /** Effective permissions in the store. */
  permissions: string[]
}

export type ValidateSellerRoleInput = {
  seller_id: string
  actor: SellerRoleActor
  /** Absent when creating. */
  role_id?: string
  name?: string
  description?: string | null
  /** Permissions the editor showed (enabled areas only). */
  permissions?: string[]
  /** Deleting: where the role's members go. */
  reassign_to?: string | null
  deleting?: boolean
}

export type ValidatedSellerRole = {
  role_id: string | null
  label: string | null
  description: string | null | undefined
  /** Final policy keys: chosen permissions plus kept dormant ones. */
  permissions: string[] | null
  reassign_to: string | null
}

const notAllowed = (message: string) =>
  new MedusaError(MedusaError.Types.NOT_ALLOWED, message)

const loadCustomRole = async (
  container: MedusaContainer,
  sellerId: string,
  roleId: string
) => {
  if (isSystemSellerRole(roleId)) {
    throw notAllowed("Built-in roles can't be changed. Duplicate the role to make your own.")
  }
  const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
  const [role] = await rbac.listRbacRoles({ id: roleId })
  if (!role || customRoleSellerId(role) !== sellerId) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Role not found.")
  }
  return role
}

/**
 * Business rules for creating, changing and deleting a store's custom role:
 * names unique in the store, only catalogue permissions, read implied, a
 * non-owner can only grant or touch permissions they hold themselves.
 */
export const validateSellerRoleStep = createStep(
  "validate-seller-role",
  async (input: ValidateSellerRoleInput, { container }) => {
    const { seller_id: sellerId, actor } = input
    const existing = input.role_id
      ? await loadCustomRole(container, sellerId, input.role_id)
      : null
    const currentKeys = existing ? await rolePermissionKeys(container, existing.id) : []
    const features = await resolveSellerFeatures(container, sellerId)
    const isDormant = (key: string) =>
      !isVendorResourceEnabled(key.split(":")[0], features)

    if (
      existing &&
      !actor.is_owner &&
      !isPermissionSubset(currentKeys.filter((key) => !isDormant(key)), actor.permissions)
    ) {
      throw notAllowed("This role has permissions you don't have, so you can't change it.")
    }

    if (input.deleting) {
      let reassignTo: string | null = null
      const sellerService = container.resolve<SellerModuleService>(MercurModules.SELLER)
      const members = await sellerService.listSellerMembers({
        seller_id: sellerId,
        role_id: input.role_id,
      })
      if (members.length) {
        if (!input.reassign_to) {
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            "Choose a role to move this role's users to."
          )
        }
        if (input.reassign_to === input.role_id) {
          throw new MedusaError(MedusaError.Types.INVALID_DATA, "Pick a different role.")
        }
        const target = isSystemSellerRole(input.reassign_to)
          ? input.reassign_to
          : (await loadCustomRole(container, sellerId, input.reassign_to)).id
        const targetKeys = (await rolePermissionKeys(container, target)).filter(
          (key) => !isDormant(key)
        )
        if (!actor.is_owner && !isPermissionSubset(targetKeys, actor.permissions)) {
          throw notAllowed("You can't move users to a role with permissions you don't have.")
        }
        reassignTo = target
      }
      return new StepResponse<ValidatedSellerRole>({
        role_id: input.role_id ?? null,
        label: null,
        description: undefined,
        permissions: null,
        reassign_to: reassignTo,
      })
    }

    let label: string | null = null
    if (input.name !== undefined || !existing) {
      label = (input.name ?? "").trim()
      if (!label) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Give the role a name.")
      }
      if (label.length > 60) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Keep the name under 60 characters.")
      }
      const lower = label.toLowerCase()
      const others = await listSellerCustomRoles(container, sellerId)
      const taken =
        SELLER_ROLES.some((role) => role.name.toLowerCase() === lower) ||
        others.some(
          (role) =>
            role.id !== existing?.id &&
            String((role.metadata as { label?: string } | null)?.label ?? "").toLowerCase() === lower
        )
      if (taken) {
        throw new MedusaError(
          MedusaError.Types.DUPLICATE_ERROR,
          "A role with this name already exists."
        )
      }
    }

    let permissions: string[] | null = null
    if (input.permissions !== undefined || !existing) {
      const requested = input.permissions ?? []
      const unknown = requested.filter((key) => !isVendorPermissionKey(key))
      if (unknown.length) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Unknown permissions: ${unknown.join(", ")}`
        )
      }
      const chosen = expandImpliedVendorPermissions(requested).filter((key) => !isDormant(key))
      if (!chosen.length) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose at least one permission.")
      }
      if (!actor.is_owner && !isPermissionSubset(chosen, actor.permissions)) {
        throw notAllowed("You can only give permissions you have yourself.")
      }
      const dormant = currentKeys.filter(isDormant)
      permissions = expandImpliedVendorPermissions([...chosen, ...dormant])
    }

    return new StepResponse<ValidatedSellerRole>({
      role_id: input.role_id ?? null,
      label,
      description: input.description,
      permissions,
      reassign_to: null,
    })
  }
)

type CreateRoleInput = { seller_id: string; label: string; description?: string | null }

export const createSellerCustomRoleStep = createStep(
  "create-seller-custom-role",
  async (input: CreateRoleInput, { container }) => {
    const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
    const [role] = await rbac.createRbacRoles([
      {
        name: customRoleName(input.seller_id, input.label),
        description: input.description ?? null,
        metadata: {
          kind: SELLER_CUSTOM_ROLE_KIND,
          seller_id: input.seller_id,
          label: input.label,
        },
      },
    ])
    return new StepResponse(role, role.id)
  },
  async (roleId: string, { container }) => {
    if (!roleId) {
      return
    }
    const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
    await rbac.deleteRbacRoles([roleId])
  }
)

type UpdateRoleInput = {
  seller_id: string
  role_id: string
  label: string | null
  description: string | null | undefined
}

export const updateSellerCustomRoleStep = createStep(
  "update-seller-custom-role",
  async (input: UpdateRoleInput, { container }) => {
    const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
    const [before] = await rbac.listRbacRoles({ id: input.role_id })
    const update: {
      id: string
      name?: string
      description?: string | null
      metadata?: Record<string, unknown>
    } = { id: input.role_id }
    if (input.label) {
      update.name = customRoleName(input.seller_id, input.label)
      update.metadata = { ...(before.metadata ?? {}), label: input.label }
    }
    if (input.description !== undefined) {
      update.description = input.description
    }
    if (update.name || update.description !== undefined) {
      await rbac.updateRbacRoles([update])
    }
    return new StepResponse(input.role_id, {
      id: before.id,
      name: before.name,
      description: before.description ?? null,
      metadata: before.metadata ?? null,
    })
  },
  async (
    before:
      | { id: string; name: string; description: string | null; metadata: Record<string, unknown> | null }
      | undefined,
    { container }
  ) => {
    if (!before) {
      return
    }
    const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
    await rbac.updateRbacRoles([before])
  }
)

type SetPoliciesInput = { role_id: string; permissions: string[] | null }

/** Makes the role's policies exactly `permissions` (catalogue keys only). */
export const setSellerRolePoliciesStep = createStep(
  "set-seller-role-policies",
  async (input: SetPoliciesInput, { container }) => {
    if (!input.permissions) {
      return new StepResponse(null, null)
    }
    const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
    const policies = await rbac.listRbacPolicies({ key: input.permissions })
    const wanted = new Map(policies.map((policy) => [policy.id, policy.key]))
    const existing = await rbac.listRbacRolePolicies({ role_id: input.role_id })
    const existingPolicyIds = new Set(existing.map((row) => row.policy_id))

    const toCreate = policies
      .filter((policy) => !existingPolicyIds.has(policy.id))
      .map((policy) => ({ role_id: input.role_id, policy_id: policy.id }))
    const toDelete = existing.filter((row) => !wanted.has(row.policy_id))

    const created = toCreate.length ? await rbac.createRbacRolePolicies(toCreate) : []
    if (toDelete.length) {
      await rbac.deleteRbacRolePolicies(toDelete.map((row) => row.id))
    }
    return new StepResponse(null, {
      role_id: input.role_id,
      created: created.map((row) => row.id),
      deleted: toDelete.map((row) => row.policy_id),
    })
  },
  async (
    undo: { role_id: string; created: string[]; deleted: string[] } | null,
    { container }
  ) => {
    if (!undo) {
      return
    }
    const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
    if (undo.created.length) {
      await rbac.deleteRbacRolePolicies(undo.created)
    }
    if (undo.deleted.length) {
      await rbac.createRbacRolePolicies(
        undo.deleted.map((policyId) => ({ role_id: undo.role_id, policy_id: policyId }))
      )
    }
  }
)

type DeleteRoleInput = { seller_id: string; role_id: string; reassign_to: string | null }

export const deleteSellerCustomRoleStep = createStep(
  "delete-seller-custom-role",
  async (input: DeleteRoleInput, { container }) => {
    const sellerService = container.resolve<SellerModuleService>(MercurModules.SELLER)
    const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
    const members = await sellerService.listSellerMembers({
      seller_id: input.seller_id,
      role_id: input.role_id,
    })
    if (members.length && input.reassign_to) {
      await sellerService.updateSellerMembers(
        members.map((member) => ({ id: member.id, role_id: input.reassign_to as string }))
      )
    }
    await rbac.softDeleteRbacRoles([input.role_id])
    return new StepResponse(null, {
      role_id: input.role_id,
      member_ids: members.map((member) => member.id),
    })
  },
  async (undo: { role_id: string; member_ids: string[] } | undefined, { container }) => {
    if (!undo) {
      return
    }
    const sellerService = container.resolve<SellerModuleService>(MercurModules.SELLER)
    const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
    await rbac.restoreRbacRoles([undo.role_id])
    if (undo.member_ids.length) {
      await sellerService.updateSellerMembers(
        undo.member_ids.map((id) => ({ id, role_id: undo.role_id }))
      )
    }
  }
)
