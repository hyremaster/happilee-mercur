import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { IRbacModuleService, RbacRoleDTO } from "@medusajs/types"
import {
  ALL_VENDOR_PERMISSION_KEYS,
  isVendorPermissionKey,
  isVendorResourceEnabled,
  MercurModules,
  resolveStoreFeatures,
  SELLER_ROLE_PERMISSIONS,
  SellerRole,
  StoreFeatureMap,
} from "@mercurjs/types"

import { SELLER_ROLES } from "./ensure-seller-default-roles"

/**
 * Custom roles are Medusa RBAC roles owned by one store. RBAC role names are
 * unique across the database, so the stored name is `seller:<seller_id>:<label>`
 * and the label people see lives in metadata.
 */
export const SELLER_CUSTOM_ROLE_KIND = "seller_custom"

export type SellerCustomRoleMetadata = {
  kind: typeof SELLER_CUSTOM_ROLE_KIND
  seller_id: string
  label: string
}

export type SellerRoleView = {
  id: string
  name: string
  description: string | null
  is_system: boolean
  /** Permissions that apply in this store (switched-off features left out). */
  permissions: string[]
  /** Permissions kept for features this store has switched off. */
  dormant_permissions: string[]
}

export type MemberAccess = {
  seller_id: string
  seller_member_id: string
  member_id: string
  role_id: string | null
  is_owner: boolean
  location_access: "all" | "selected"
  location_ids: string[]
  /** Effective permissions in this store. */
  permissions: string[]
  features: StoreFeatureMap
}

export const isSystemSellerRole = (roleId: string): roleId is SellerRole =>
  SELLER_ROLES.some((role) => role.id === roleId)

const namePrefix = (sellerId: string) => `seller:${sellerId}:`

export const customRoleName = (sellerId: string, label: string) =>
  `${namePrefix(sellerId)}${label.trim().toLowerCase()}`

const asCustomMetadata = (
  role: Pick<RbacRoleDTO, "metadata">
): SellerCustomRoleMetadata | null => {
  const metadata = role.metadata as Partial<SellerCustomRoleMetadata> | null | undefined
  if (metadata?.kind === SELLER_CUSTOM_ROLE_KIND && metadata.seller_id && metadata.label) {
    return metadata as SellerCustomRoleMetadata
  }
  return null
}

export const customRoleSellerId = (role: Pick<RbacRoleDTO, "metadata">) =>
  asCustomMetadata(role)?.seller_id ?? null

export async function resolveSellerFeatures(
  container: MedusaContainer,
  sellerId: string
): Promise<StoreFeatureMap> {
  const profileService = container.resolve<{
    listStoreProfiles(
      filters: { seller_id: string },
      config: { take: number }
    ): Promise<{ industry: string | null; feature_overrides: unknown }[]>
  }>(MercurModules.MARKETPLACE_PROFILE)
  const [profile] = await profileService.listStoreProfiles(
    { seller_id: sellerId },
    { take: 1 }
  )
  return resolveStoreFeatures(profile?.industry, profile?.feature_overrides).features
}

export const enabledPermissionKeys = (features: StoreFeatureMap) =>
  ALL_VENDOR_PERMISSION_KEYS.filter((key) =>
    isVendorResourceEnabled(key.split(":")[0], features)
  )

/** Catalogue permissions a role holds, ignoring store features. */
export async function rolePermissionKeys(
  container: MedusaContainer,
  roleId: string
): Promise<string[]> {
  if (isSystemSellerRole(roleId)) {
    const permissions = SELLER_ROLE_PERMISSIONS[roleId]
    return permissions === "*" ? [...ALL_VENDOR_PERMISSION_KEYS] : [...permissions]
  }
  const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
  const policies = await rbac.listPoliciesForRole(roleId)
  const keys = new Set(policies.map((policy) => policy.key))
  return ALL_VENDOR_PERMISSION_KEYS.filter((key) => keys.has(key))
}

/** The store's custom roles (not the built-in ones). */
export async function listSellerCustomRoles(
  container: MedusaContainer,
  sellerId: string
): Promise<RbacRoleDTO[]> {
  const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
  const roles = await rbac.listRbacRoles({})
  return roles.filter((role) => customRoleSellerId(role) === sellerId)
}

export async function toSellerRoleView(
  container: MedusaContainer,
  role: RbacRoleDTO,
  features: StoreFeatureMap
): Promise<SellerRoleView> {
  const keys = await rolePermissionKeys(container, role.id)
  const metadata = asCustomMetadata(role)
  const system = SELLER_ROLES.find((definition) => definition.id === role.id)
  return {
    id: role.id,
    name: metadata?.label ?? system?.name ?? role.name,
    description: role.description ?? system?.description ?? null,
    is_system: !!system,
    permissions: keys.filter((key) => isVendorResourceEnabled(key.split(":")[0], features)),
    dormant_permissions: keys.filter(
      (key) => !isVendorResourceEnabled(key.split(":")[0], features)
    ),
  }
}

/** Built-in roles first, then the store's own. */
export async function listSellerRoleViews(
  container: MedusaContainer,
  sellerId: string,
  features: StoreFeatureMap
): Promise<SellerRoleView[]> {
  const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
  const systemRoles = await rbac.listRbacRoles({ id: SELLER_ROLES.map((role) => role.id) })
  const ordered = SELLER_ROLES.map((definition) =>
    systemRoles.find((role) => role.id === definition.id)
  ).filter((role): role is RbacRoleDTO => !!role)
  const custom = (await listSellerCustomRoles(container, sellerId)).sort((a, b) =>
    (asCustomMetadata(a)?.label ?? "").localeCompare(asCustomMetadata(b)?.label ?? "")
  )
  return Promise.all(
    [...ordered, ...custom].map((role) => toSellerRoleView(container, role, features))
  )
}

/** True when the role is built-in or belongs to this store. */
export async function isRoleOfSeller(
  container: MedusaContainer,
  sellerId: string,
  roleId: string
): Promise<boolean> {
  if (isSystemSellerRole(roleId)) {
    return true
  }
  const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
  const [role] = await rbac.listRbacRoles({ id: roleId })
  return !!role && customRoleSellerId(role) === sellerId
}

type SellerMemberRow = {
  id: string
  member_id: string
  role_id: string | null
  is_owner: boolean
  location_access?: string | null
  location_ids?: string[] | null
}

const toMemberAccess = async (
  container: MedusaContainer,
  sellerId: string,
  row: SellerMemberRow,
  features: StoreFeatureMap
): Promise<MemberAccess> => {
  const enabled = enabledPermissionKeys(features)
  let permissions: string[]
  if (row.is_owner) {
    permissions = enabled
  } else if (row.role_id) {
    const keys = new Set(await rolePermissionKeys(container, row.role_id))
    permissions = enabled.filter((key) => keys.has(key))
  } else {
    permissions = []
  }
  const selected = !row.is_owner && row.location_access === "selected"
  return {
    seller_id: sellerId,
    seller_member_id: row.id,
    member_id: row.member_id,
    role_id: row.role_id,
    is_owner: row.is_owner,
    location_access: selected ? "selected" : "all",
    location_ids: selected ? (row.location_ids ?? []) : [],
    permissions,
    features,
  }
}

const MEMBER_FIELDS = ["id", "member_id", "role_id", "is_owner", "location_access", "location_ids"]

/** What a member may do in a store; null when they aren't a member. */
export async function getMemberAccess(
  container: MedusaContainer,
  sellerId: string,
  memberId: string
): Promise<MemberAccess | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller_member",
    fields: MEMBER_FIELDS,
    filters: { seller_id: sellerId, member_id: memberId },
  })
  const row = data[0] as SellerMemberRow | undefined
  if (!row) {
    return null
  }
  const features = await resolveSellerFeatures(container, sellerId)
  return toMemberAccess(container, sellerId, row, features)
}

/** Same as getMemberAccess, by seller_member id. */
export async function getSellerMemberAccess(
  container: MedusaContainer,
  sellerId: string,
  sellerMemberId: string
): Promise<MemberAccess | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller_member",
    fields: MEMBER_FIELDS,
    filters: { seller_id: sellerId, id: sellerMemberId },
  })
  const row = data[0] as SellerMemberRow | undefined
  if (!row) {
    return null
  }
  const features = await resolveSellerFeatures(container, sellerId)
  return toMemberAccess(container, sellerId, row, features)
}

export const isPermissionSubset = (keys: string[], allowed: string[]) => {
  const set = new Set(allowed)
  return keys.filter(isVendorPermissionKey).every((key) => set.has(key))
}

/** Ids of the store's stock locations (branches). */
export async function listSellerLocationIds(
  container: MedusaContainer,
  sellerId: string
): Promise<string[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "stock_location_seller",
    fields: ["stock_location_id"],
    filters: { seller_id: sellerId },
  })
  return (data as { stock_location_id: string }[]).map((row) => row.stock_location_id)
}

/** The name people see for a role (built-in or the store's own), or null. */
export async function roleDisplayName(
  container: MedusaContainer,
  roleId: string | null | undefined
): Promise<string | null> {
  if (!roleId) {
    return null
  }
  const system = SELLER_ROLES.find((definition) => definition.id === roleId)
  if (system) {
    return system.name
  }
  const rbac = container.resolve<IRbacModuleService>(Modules.RBAC)
  const [role] = await rbac.listRbacRoles({ id: roleId })
  return role ? asCustomMetadata(role)?.label ?? role.name : null
}
