import {
  AuthenticatedMedusaRequest,
  hasPermission,
  MedusaNextFunction,
  MedusaResponse,
} from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  getVendorPermissionArea,
  MercurModules,
  resolveStoreFeatures,
} from "@mercurjs/types"

import { summaryCache } from "../../../workflows/product-overview/utils/summary-cache"
import { touchMemberLastSeen } from "./team-activity"
import MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import {
  getOrderBranches,
  locationIdsInBody,
  resolveOrderId,
  scrubResponseForBranches,
} from "./branch-scope"
import {
  HttpMethod,
  matchVendorRoute,
  MEMBER,
  PUBLIC,
  VendorRouteMatch,
  VendorRoutePermission,
} from "./route-permissions"

export type VendorPermissionsMode = "enforce" | "log" | "off"

/**
 * `VENDOR_PERMISSIONS_MODE`:
 * - `log` (default): check every request, log what would be refused, refuse nothing.
 * - `enforce`: refuse.
 * - `off`: skip the check.
 */
export const getVendorPermissionsMode = (): VendorPermissionsMode => {
  const value = (process.env.VENDOR_PERMISSIONS_MODE ?? "").trim().toLowerCase()
  if (value === "enforce" || value === "off") {
    return value
  }
  return "log"
}

type Membership = {
  sellerId: string
  roleId: string | null
  isOwner: boolean
  /** Branches the member is limited to; null = all. */
  allowedLocations: string[] | null
}

const requestPath = (req: AuthenticatedMedusaRequest): string =>
  (req.originalUrl || req.url || "").split("?")[0]

const loadMembership = async (
  req: AuthenticatedMedusaRequest,
  sellerId: string
): Promise<Membership | null> => {
  const memberId = req.auth_context?.actor_id
  if (!memberId) {
    return null
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "seller_member",
    fields: ["role_id", "is_owner", "location_access", "location_ids"],
    filters: { seller_id: sellerId, member_id: memberId },
  })
  const row = data[0] as
    | {
        role_id?: string | null
        is_owner?: boolean
        location_access?: string | null
        location_ids?: string[] | null
      }
    | undefined
  if (!row) {
    return null
  }
  const limited = !row.is_owner && row.location_access === "selected"
  return {
    sellerId,
    roleId: row.role_id ?? null,
    isOwner: !!row.is_owner,
    allowedLocations: limited ? (row.location_ids ?? []) : null,
  }
}

/**
 * Branch isolation for members limited to some branches: the record in the
 * path must be at one of their branches (an order moved away stays readable),
 * a body may only name their branches, adding/removing branches needs all of
 * them, and other branches' rows are dropped from responses.
 */
const checkBranchScope = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
  match: VendorRouteMatch,
  membership: Membership,
  method: string
): Promise<MedusaError | null> => {
  const allowed = membership.allowedLocations
  if (!allowed) {
    return null
  }
  const notFound = new MedusaError(MedusaError.Types.NOT_FOUND, "Not found.")
  const allowedSet = new Set(allowed)

  if (match.rule.allBranchesOnly?.includes(method as HttpMethod)) {
    return new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Only people with access to all branches can add or remove branches."
    )
  }

  const branch = match.rule.branch
  if (branch) {
    const id = match.params[branch.param]
    if (branch.kind === "location") {
      if (!allowedSet.has(id)) {
        return notFound
      }
    } else {
      const orderId = await resolveOrderId(req.scope, branch.kind, id)
      if (!orderId) {
        return notFound
      }
      const { current, past } = await getOrderBranches(req.scope, membership.sellerId, orderId)
      const atBranch = !!current && allowedSet.has(current)
      const wasAtBranch = past.some((location) => allowedSet.has(location))
      if (!atBranch && !(method === "GET" && wasAtBranch)) {
        return notFound
      }
    }
  }

  if (method !== "GET" && locationIdsInBody(req.body).some((id) => !allowedSet.has(id))) {
    return notFound
  }

  if (method === "GET") {
    scrubResponseForBranches(res, allowed)
  }
  return null
}

const isFeatureEnabled = async (
  req: AuthenticatedMedusaRequest,
  sellerId: string,
  resource: string
): Promise<boolean> => {
  const area = getVendorPermissionArea(resource)
  if (!area?.feature) {
    return true
  }
  const profileService = req.scope.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const [profile] = await profileService.listStoreProfiles(
    { seller_id: sellerId },
    { take: 1 }
  )
  const { features } = resolveStoreFeatures(
    profile?.industry,
    profile?.feature_overrides
  )
  return features[area.feature] === true
}

/**
 * Checks every `/vendor/*` request against the route-permission table, in
 * order: store feature (404 when the store doesn't have the area), then the
 * member's role (403). Store owners pass the role check. Routes with no rule
 * are refused.
 */
export async function vendorAccessMiddleware(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  const mode = getVendorPermissionsMode()
  if (mode === "off") {
    return next()
  }

  const method = req.method.toUpperCase()
  const path = requestPath(req)

  const logRefusal = (reason: string) => {
    const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
    logger.warn(
      `[vendor-access] would refuse ${method} ${path}: ${reason} (member ${req.auth_context?.actor_id ?? "none"})`
    )
  }

  const refuse = (error: MedusaError, reason: string) => {
    if (mode === "enforce") {
      return next(error)
    }
    logRefusal(reason)
    return next()
  }

  try {
    const match = matchVendorRoute(method, path)
    if (!match || !match.access) {
      return refuse(
        new MedusaError(
          MedusaError.Types.FORBIDDEN,
          "You don't have access to this action."
        ),
        "no access rule for this route"
      )
    }

    const access = match.access
    if (access === PUBLIC) {
      return next()
    }

    // A store named in the path must be the selected store: refused in every
    // mode, it would otherwise read or change another store's data.
    if (match.rule.sameSeller) {
      const named = match.params[match.rule.sameSeller]
      if (!req.seller_context || named !== req.seller_context.seller_id) {
        return next(new MedusaError(MedusaError.Types.NOT_FOUND, "Not found."))
      }
    }

    let membership: Membership | null
    if (match.rule.sellerParam) {
      // Store-onboarding routes skip the x-seller-id middleware; their handlers
      // still refuse non-members, so only members get past here.
      membership = await loadMembership(req, match.params[match.rule.sellerParam])
      if (!membership) {
        return next()
      }
    } else {
      const context = req.seller_context
      if (!context) {
        return refuse(
          new MedusaError(
            MedusaError.Types.FORBIDDEN,
            "You don't have access to this action."
          ),
          "no store selected"
        )
      }
      membership = {
        sellerId: context.seller_id,
        roleId: context.seller_member?.role_id ?? null,
        isOwner: !!(context.seller_member as { is_owner?: boolean } | undefined)?.is_owner,
        allowedLocations: context.allowed_location_ids ?? null,
      }
    }

    touchMemberLastSeen(req.scope, membership.sellerId, req.auth_context?.actor_id)

    if (method !== "GET" && access !== MEMBER) {
      const changedSeller = membership.sellerId
      res.once("finish", () => summaryCache.invalidate(changedSeller))
    }

    // Branch limits are set per member by an admin, so they apply in log mode too.
    const passBranches = async () => {
      const error = await checkBranchScope(req, res, match, membership as Membership, method)
      return error ? next(error) : next()
    }

    if (access === MEMBER) {
      return passBranches()
    }

    // In log mode a would-be refusal still goes through the branch check.
    const refuseThenBranches = (error: MedusaError, reason: string) =>
      mode === "enforce" ? next(error) : (logRefusal(reason), passBranches())

    const permission: VendorRoutePermission = access
    if (!(await isFeatureEnabled(req, membership.sellerId, permission.resource))) {
      return refuseThenBranches(
        new MedusaError(MedusaError.Types.NOT_FOUND, "Not found."),
        `store feature for ${permission.resource} is off`
      )
    }

    if (membership.isOwner) {
      return next()
    }

    const allowed =
      !!membership.roleId &&
      (await hasPermission({
        roles: [membership.roleId],
        actions: [{ resource: permission.resource, operation: permission.operation }],
        container: req.scope,
      }))

    if (!allowed) {
      return refuseThenBranches(
        new MedusaError(
          MedusaError.Types.FORBIDDEN,
          "You don't have permission to do this. Ask a store administrator."
        ),
        `role ${membership.roleId ?? "none"} lacks ${permission.resource}:${permission.operation}`
      )
    }

    return passBranches()
  } catch (error) {
    return next(error)
  }
}
