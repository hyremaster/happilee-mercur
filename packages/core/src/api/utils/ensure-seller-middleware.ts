import {
  AuthenticatedMedusaRequest,
  MedusaNextFunction,
  MedusaResponse,
} from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { IRbacModuleService } from "@medusajs/types"
import { ensureSellerDefaultRoles } from "../../modules/seller/utils/ensure-seller-default-roles"
import { SellerContext } from "../../types/seller-context"

const SELLER_ID_HEADER = "x-seller-id"

/**
 * The built-in roles' permissions only change with a deploy, so they are
 * checked once per API process and then every 10 minutes, not on every
 * vendor request (each check reads every RBAC policy, ~200-300 ms).
 */
const ROLE_CHECK_EVERY_MS = 10 * 60 * 1000
let rolesChecked: { at: number; done: Promise<void> } | null = null

const ensureDefaultRolesPeriodically = (rbac: IRbacModuleService): Promise<void> => {
  const now = Date.now()
  if (rolesChecked && now - rolesChecked.at <= ROLE_CHECK_EVERY_MS) {
    return rolesChecked.done
  }
  const done = ensureSellerDefaultRoles(rbac).then(
    () => undefined,
    (error: unknown) => {
      rolesChecked = null
      throw error
    }
  )
  rolesChecked = { at: now, done }
  return done
}

export async function ensureSellerMiddleware(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  let sellerId = req.get(SELLER_ID_HEADER) || req.session?.seller_id

  if (!sellerId) {
    return next(
      new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `${SELLER_ID_HEADER} header is required for vendor routes`
      )
    )
  }

  const memberId = req.auth_context.actor_id
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const { data: sellerMembers } = await query.graph(
    {
      entity: "seller_member",
      fields: [
        "id",
        "seller_id",
        "member_id",
        "role_id",
        "is_owner",
        "location_access",
        "location_ids",
        "seller.*",
      ],
      filters: {
        seller_id: sellerId,
        member_id: memberId,
      },
    },
    { cache: { enable: true } }
  )

  if (!sellerMembers.length) {
    return next(
      new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "You are not a member of this seller account"
      )
    )
  }

  const sellerMember = sellerMembers[0]

  const limited = !sellerMember.is_owner && sellerMember.location_access === "selected"

  req.seller_context = {
    seller_id: sellerId,
    seller_member: sellerMember,
    currency_code: sellerMember.seller.currency_code,
    allowed_location_ids: limited ? (sellerMember.location_ids ?? []) : null,
  } as SellerContext

  if (sellerMember.role_id) {
    const rbacService: IRbacModuleService = req.scope.resolve(Modules.RBAC)

    await ensureDefaultRolesPeriodically(rbacService)

    req.auth_context.app_metadata = {
      ...req.auth_context.app_metadata,
      roles: [sellerMember.role_id],
    }
  }

  next()
}
