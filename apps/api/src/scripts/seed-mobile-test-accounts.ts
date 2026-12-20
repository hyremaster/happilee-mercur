import { createProductsWorkflow } from "@medusajs/medusa/core-flows"
import {
  ExecArgs,
  IAuthModuleService,
  IOrderModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  acceptMemberInviteWorkflow,
  approveSellerWorkflow,
  createMemberInvitesWorkflow,
  createSellerAccountWorkflow,
  createSellerStockLocationsWorkflow,
} from "@mercurjs/core/workflows"
import { MercurModules, SellerRole } from "@mercurjs/types"

/**
 * Test accounts for the vendor mobile app on a dev/stage server: a test store
 * with two branches, its owner, an order manager for all branches, an order
 * manager for branch A only, two products with SKUs/barcodes and two orders.
 *
 * The password comes only from MOBILE_TEST_PASSWORD (never printed). Emails are
 * <prefix>-owner|staff|branch@<domain>, default mobile-test@example.com style.
 * Safe to run again: stops if the owner already exists.
 *
 *   MOBILE_TEST_PASSWORD=… bunx medusa exec ./src/scripts/seed-mobile-test-accounts.ts
 *
 * Never run against production.
 */

type Logger = { info(message: string): void; warn(message: string): void }

const SKU = { small: "MT-PARA-10", large: "MT-PARA-15", syrup: "MT-SYRUP-100" }

async function register(auth: IAuthModuleService, email: string, password: string) {
  const { success, authIdentity, error } = await auth.register("emailpass", {
    body: { email, password },
  })
  if (!success || !authIdentity) {
    throw new Error(`Couldn't create sign-in for ${email}: ${error ?? "unknown error"}`)
  }
  return authIdentity.id
}

async function createTestOrder(
  container: MedusaContainer,
  sellerId: string,
  locationId: string,
  customer: { first_name: string; city: string },
  items: { title: string; quantity: number; unit_price: number }[]
) {
  const [order] = await container.resolve<IOrderModuleService>(Modules.ORDER).createOrders([
    {
      currency_code: "inr",
      email: "customer@example.com",
      shipping_address: {
        first_name: customer.first_name,
        last_name: "Test",
        phone: "+91 90000 00000",
        address_1: "1 Example Road",
        city: customer.city,
        postal_code: "682001",
        country_code: "in",
      },
      items,
    },
  ])
  await container.resolve(ContainerRegistrationKeys.LINK).create({
    [Modules.ORDER]: { order_id: order.id },
    [MercurModules.SELLER]: { seller_id: sellerId },
  })
  await container
    .resolve<{ createOrderExtensions(data: Record<string, unknown>[]): Promise<unknown> }>(
      MercurModules.MARKETPLACE_PROFILE
    )
    .createOrderExtensions([
      {
        order_id: order.id,
        seller_id: sellerId,
        current_status: "order_placed",
        fulfilment_location_id: locationId,
      },
    ])
  return order.id
}

export default async function seedMobileTestAccounts({ container }: ExecArgs) {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const password = process.env.MOBILE_TEST_PASSWORD ?? ""
  if (password.length < 12) {
    throw new Error("Set MOBILE_TEST_PASSWORD (at least 12 characters).")
  }
  const prefix = process.env.MOBILE_TEST_EMAIL_PREFIX?.trim() || "mobile-test"
  const domain = process.env.MOBILE_TEST_EMAIL_DOMAIN?.trim() || "example.com"
  const email = {
    owner: `${prefix}-owner@${domain}`,
    staff: `${prefix}-staff@${domain}`,
    branch: `${prefix}-branch@${domain}`,
  }

  const auth = container.resolve<IAuthModuleService>(Modules.AUTH)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const existing = await auth.listProviderIdentities({ entity_id: email.owner, provider: "emailpass" })
  if (existing.length) {
    const { data } = await query.graph({
      entity: "seller_member",
      fields: ["seller_id"],
      filters: { member: { email: email.owner } },
    })
    logger.info(
      `[mobile-test] Already set up (owner ${email.owner}, store ${(data[0] as { seller_id?: string } | undefined)?.seller_id ?? "?"}). Nothing changed.`
    )
    return { already: true, emails: email }
  }

  // Store and owner.
  const ownerIdentity = await register(auth, email.owner, password)
  const { result: seller } = await createSellerAccountWorkflow(container).run({
    input: {
      auth_identity_id: ownerIdentity,
      member_email: email.owner,
      seller: { name: `Mobile Test Store (${prefix})`, email: email.owner, currency_code: "inr" },
    },
  })
  const sellerId = (seller as { id: string }).id
  await approveSellerWorkflow(container).run({ input: { seller_id: sellerId } })

  // Two branches.
  const { result: locations } = await createSellerStockLocationsWorkflow(container).run({
    input: {
      seller_id: sellerId,
      locations: [
        { name: "Test Branch A", address: { address_1: "1 Example Road", city: "Kochi", country_code: "in" } },
        { name: "Test Branch B", address: { address_1: "2 Example Road", city: "Kochi", country_code: "in" } },
      ],
    },
  })
  const [branchA, branchB] = (locations as { id: string }[]).map((l) => l.id)

  // Staff: invited and accepted, like real staff.
  const { result: invites } = await createMemberInvitesWorkflow(container).run({
    input: [
      { seller_id: sellerId, email: email.staff, role_id: SellerRole.ORDER_MANAGEMENT, location_access: "all" },
      {
        seller_id: sellerId,
        email: email.branch,
        role_id: SellerRole.ORDER_MANAGEMENT,
        location_access: "selected",
        location_ids: [branchA],
      },
    ],
  })
  for (const invite of invites as { email: string; token: string }[]) {
    await acceptMemberInviteWorkflow(container).run({
      input: {
        invite_token: invite.token,
        auth_identity_id: await register(auth, invite.email, password),
        first_name: invite.email === email.staff ? "All-branch" : "Branch-A",
        last_name: "Staff",
      },
    })
  }

  // Products to scan and switch on/off.
  await createProductsWorkflow(container).run({
    input: {
      products: [
        {
          title: "Test Paracetamol 500",
          status: "published",
          options: [{ title: "Pack", values: ["Strip of 10", "Strip of 15"] }],
          variants: [
            {
              title: "Strip of 10",
              sku: SKU.small,
              barcode: "8900000000011",
              options: { Pack: "Strip of 10" },
              prices: [{ currency_code: "inr", amount: 25 }],
              manage_inventory: false,
            },
            {
              title: "Strip of 15",
              sku: SKU.large,
              barcode: "8900000000028",
              options: { Pack: "Strip of 15" },
              prices: [{ currency_code: "inr", amount: 36 }],
              manage_inventory: false,
            },
          ],
        },
        {
          title: "Test Cough Syrup 100ml",
          status: "published",
          options: [{ title: "Size", values: ["100ml"] }],
          variants: [
            {
              title: "100ml",
              sku: SKU.syrup,
              ean: "8900000000035",
              options: { Size: "100ml" },
              prices: [{ currency_code: "inr", amount: 95 }],
              manage_inventory: false,
            },
          ],
        },
      ],
      additional_data: { seller_id: sellerId },
    },
  })

  // One order at each branch.
  await createTestOrder(container, sellerId, branchA, { first_name: "Asha", city: "Kochi" }, [
    { title: "Test Paracetamol 500 - Strip of 10", quantity: 2, unit_price: 25 },
  ])
  await createTestOrder(container, sellerId, branchB, { first_name: "Ravi", city: "Kochi" }, [
    { title: "Test Cough Syrup 100ml", quantity: 1, unit_price: 95 },
  ])

  logger.info(
    `[mobile-test] Store ${sellerId}: owner ${email.owner}, all-branch order staff ${email.staff}, ` +
      `branch-A order staff ${email.branch}; branches ${branchA} (A), ${branchB} (B); ` +
      `SKUs ${Object.values(SKU).join(", ")}; 2 orders. Password: MOBILE_TEST_PASSWORD.`
  )
  return { already: false, seller_id: sellerId, branch_ids: [branchA, branchB], emails: email }
}
