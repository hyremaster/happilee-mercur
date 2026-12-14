import crypto from "crypto"
import path from "path"

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  IRegionModuleService,
  ISalesChannelModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"

import { createSellerUser } from "../../../helpers/create-seller-user"
import { createCustomerUser } from "../../../helpers/create-customer-user"
import { enableStorePayments } from "../../../helpers/enable-store-payments"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../helpers/create-admin-user"

/** Razorpay is faked for both the SDK (provider) and fetch (UPI intent). */
const razorpay = {
  orders: new Map<string, { id: string; amount: number; currency: string }>(),
  payments: new Map<string, Record<string, unknown>>(),
  notes: new Map<string, Record<string, string>>(),
  next: 0,
}

const paymentsOfOrder = (orderId: string) =>
  [...razorpay.payments.values()].filter((p) => p.order_id === orderId)

jest.doMock(
  require.resolve("razorpay", {
    paths: [
      path.join(__dirname, "../../../../packages/providers/payment-razorpay"),
    ],
  }),
  () =>
    class FakeRazorpay {
      orders = {
        create: async (input: { amount: number; currency: string }) => {
          const order = {
            id: `order_fake_${++razorpay.next}`,
            amount: input.amount,
            currency: input.currency,
          }
          razorpay.orders.set(order.id, order)
          return order
        },
        fetchPayments: async (orderId: string) => ({
          items: paymentsOfOrder(orderId),
        }),
      }
    }
)

const providerPg = require.resolve("pg", {
  paths: [
    path.join(__dirname, "../../../../packages/providers/payment-razorpay"),
  ],
})
jest.doMock(providerPg, () => {
  const pg = jest.requireActual(providerPg)
  class QuietPool extends pg.Pool {
    constructor(config: unknown) {
      super(config)
      this.on("error", () => {})
    }
  }
  return { ...pg, Pool: QuietPool }
})

const KEY_ID = "rzp_test_integration"
const WEBHOOK_SECRET = "integration-webhook-secret"
const COORDS = { latitude: 8.4875, longitude: 76.9525 }
const ADDRESS = {
  first_name: "Test",
  last_name: "Customer",
  address_1: "MG Road",
  city: "Thiruvananthapuram",
  country_code: "in",
  postal_code: "695001",
  phone: "+91 90000 00000",
}

type Headers = { headers: Record<string, string> }

jest.setTimeout(180000)

medusaIntegrationTestRunner({
  testSuite: ({ getContainer, api, dbConnection }) => {
    describe("Store - Razorpay UPI intent", () => {
      let container: MedusaContainer
      let storeHeaders: Headers
      let publishableHeaders: Headers
      let sellerId: string
      let regionId: string
      let salesChannelId: string
      let variantId: string
      let shippingOptionId: string
      let counter = 0

      const realFetch = global.fetch

      beforeAll(() => {
        container = getContainer()
        // The Razorpay provider opens its own pool from this.
        process.env.DATABASE_URL = container.resolve(
          ContainerRegistrationKeys.CONFIG_MODULE
        ).projectConfig.databaseUrl as string

        global.fetch = (async (
          input: string | URL | Request,
          init?: RequestInit
        ) => {
          const url = String(input)
          if (!url.startsWith("https://api.razorpay.com/v1")) {
            return realFetch(input, init)
          }
          const route = url.replace("https://api.razorpay.com/v1", "")
          const reply = (body: unknown) =>
            new Response(JSON.stringify(body), { status: 200 })

          if (route === "/payments/create/upi") {
            const body = JSON.parse(String(init?.body))
            const id = `pay_fake_${++razorpay.next}`
            razorpay.payments.set(id, {
              id,
              amount: body.amount,
              currency: body.currency,
              order_id: body.order_id,
              notes: body.notes,
              status: "created",
            })
            return reply({ razorpay_payment_id: id, link: `upi://pay?tr=${id}` })
          }
          const [, resource, id, sub] = route.split("/")
          if (resource === "payments") {
            return reply(razorpay.payments.get(id))
          }
          if (sub === "payments") {
            return reply({ items: paymentsOfOrder(id) })
          }
          return reply({ ...razorpay.orders.get(id), status: "created" })
        }) as typeof fetch
      })

      afterAll(() => {
        global.fetch = realFetch
      })

      beforeEach(async () => {
        const created = await createSellerUser(container, {
          email: `upi-seller-${++counter}@example.com`,
          name: `UPI Store ${counter}`,
        })
        sellerId = created.seller.id
        const sellerHeaders = created.headers as Headers
        await enableStorePayments(container, sellerId)

        const profile = container.resolve(MercurModules.MARKETPLACE_PROFILE)
        await profile.createStorePaymentGateways({
          seller_id: sellerId,
          gateway: "razorpay",
          label: "main",
          is_active: true,
          credentials: {
            key_id: KEY_ID,
            key_secret: "integration-secret",
            webhook_secret: WEBHOOK_SECRET,
          },
          metadata: { upi_intent_enabled: true },
        })

        publishableHeaders = generateStoreHeaders({
          publishableKey: await generatePublishableKey(container),
        })
        const customer = await createCustomerUser(container, {
          email: `upi-shopper-${counter}@example.com`,
        })
        storeHeaders = {
          headers: {
            ...publishableHeaders.headers,
            ...customer.headers.headers,
          },
        }

        salesChannelId = (
          await container
            .resolve<ISalesChannelModuleService>(Modules.SALES_CHANNEL)
            .createSalesChannels({ name: "UPI Channel" })
        ).id
        regionId = (
          await container
            .resolve<IRegionModuleService>(Modules.REGION)
            .createRegions({
              name: "India",
              currency_code: "inr",
              countries: ["in"],
            })
        ).id
        const link = container.resolve(ContainerRegistrationKeys.LINK)
        for (const payment_provider_id of [
          "pp_system_default",
          "pp_razorpay_razorpay",
        ]) {
          await link.create({
            [Modules.REGION]: { region_id: regionId },
            [Modules.PAYMENT]: { payment_provider_id },
          })
        }

        const shippingProfileId = (
          await api.post(
            `/vendor/shipping-profiles`,
            { name: `UPI Profile ${counter}`, type: "default" },
            sellerHeaders
          )
        ).data.shipping_profile.id

        const location = (
          await api.post(
            `/vendor/stock-locations`,
            { name: `UPI Shop ${counter}` },
            sellerHeaders
          )
        ).data.stock_location
        await api.post(
          `/vendor/stock-locations/${location.id}/fulfillment-providers`,
          { add: ["manual_manual"] },
          sellerHeaders
        )
        await api.post(
          `/vendor/stock-locations/${location.id}/sales-channels`,
          { add: [salesChannelId] },
          sellerHeaders
        )
        await profile.createStoreLocationDetails({
          stock_location_id: location.id,
          ...COORDS,
        })
        await profile.createStoreDeliveryAreas({
          seller_id: sellerId,
          stock_location_id: location.id,
          area_name: "Everywhere",
          area_type: "all",
        })
        await api.post(
          `/vendor/stock-locations/${location.id}/fulfillment-sets`,
          { name: `shipping ${counter}`, type: "shipping" },
          sellerHeaders
        )
        const set = (
          await api.get(
            `/vendor/stock-locations/${location.id}?fields=*fulfillment_sets`,
            sellerHeaders
          )
        ).data.stock_location.fulfillment_sets[0]
        const zone = await api.post(
          `/vendor/fulfillment-sets/${set.id}/service-zones`,
          {
            name: `zone ${counter}`,
            geo_zones: [{ type: "country", country_code: "in" }],
          },
          sellerHeaders
        )
        shippingOptionId = (
          await api.post(
            `/vendor/shipping-options`,
            {
              name: "Standard Shipping",
              service_zone_id: zone.data.fulfillment_set.service_zones[0].id,
              shipping_profile_id: shippingProfileId,
              provider_id: "manual_manual",
              price_type: "flat",
              type: {
                label: "Standard",
                description: "Standard",
                code: "standard",
              },
              prices: [{ currency_code: "inr", amount: 0 }],
              rules: [
                {
                  attribute: "enabled_in_store",
                  value: "true",
                  operator: "eq",
                },
              ],
            },
            sellerHeaders
          )
        ).data.shipping_option.id

        variantId = (
          await api.post(
            `/vendor/products`,
            {
              status: "published",
              title: `Face Wash ${counter}`,
              options: [{ title: "Size", values: ["100ml"] }],
              variants: [
                {
                  title: "100ml",
                  options: { Size: "100ml" },
                  prices: [{ currency_code: "inr", amount: 150 }],
                  manage_inventory: false,
                },
              ],
              sales_channels: [{ id: salesChannelId }],
              shipping_profile_id: shippingProfileId,
            },
            sellerHeaders
          )
        ).data.product.variants[0].id
      })

      const soft = (request: Promise<any>) => request.catch((e) => e.response)

      const createCart = async () => {
        const cart = (
          await api.post(
            `/store/carts`,
            {
              region_id: regionId,
              sales_channel_id: salesChannelId,
              currency_code: "inr",
              email: "shopper@example.com",
              shipping_address: { ...ADDRESS, metadata: COORDS },
              billing_address: ADDRESS,
            },
            storeHeaders
          )
        ).data.cart
        await addItem(cart.id)
        await api.post(
          `/store/carts/${cart.id}/shipping-methods`,
          { option_id: shippingOptionId },
          storeHeaders
        )
        const collection = (
          await api.post(
            `/store/payment-collections`,
            { cart_id: cart.id },
            storeHeaders
          )
        ).data.payment_collection
        return { cartId: cart.id as string, collectionId: collection.id }
      }

      const addItem = (cartId: string) =>
        api.post(
          `/store/carts/${cartId}/line-items`,
          { variant_id: variantId, quantity: 1 },
          storeHeaders
        )

      const startSession = (collectionId: string, seller = sellerId) =>
        soft(
          api.post(
            `/store/payment-collections/${collectionId}/payment-sessions`,
            {
              provider_id: "pp_razorpay_razorpay",
              data: { seller_id: seller },
            },
            storeHeaders
          )
        )

      const intent = (cartId: string) =>
        soft(
          api.post(
            `/store/carts/${cartId}/upi-intent`,
            { provider: "google_pay" },
            storeHeaders
          )
        )

      const status = async (cartId: string) =>
        (await api.get(`/store/carts/${cartId}/upi-intent/status`, storeHeaders))
          .data

      const webhook = (paymentId: string, secret = WEBHOOK_SECRET) => {
        const payment = razorpay.payments.get(paymentId)!
        const body = JSON.stringify({
          event: "payment.captured",
          payload: { payment: { entity: payment } },
        })
        return soft(
          api.post(`/hooks/razorpay-upi`, body, {
            headers: {
              "content-type": "application/json",
              "x-razorpay-signature": crypto
                .createHmac("sha256", secret)
                .update(body)
                .digest("hex"),
            },
          })
        )
      }

      const capture = (paymentId: string) => {
        razorpay.payments.get(paymentId)!.status = "captured"
      }

      const orderGroupsFor = async (cartId: string) => {
        const { data } = await container
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({ entity: "order_group", fields: ["id", "cart_id"] })
        return data.filter((g: { cart_id?: string }) => g.cart_id === cartId)
      }

      /** A cart taken all the way to a UPI intent link. */
      const paying = async () => {
        const cart = await createCart()
        await startSession(cart.collectionId)
        const res = await intent(cart.cartId)
        expect([res.status, res.data.code, res.data.message]).toEqual([200, undefined, undefined])
        return { ...cart, paymentId: res.data.payment_id as string, res }
      }

      it("refuses a payment session for another store's Razorpay account", async () => {
        const other = await createSellerUser(container, {
          email: `upi-other-${++counter}@example.com`,
          name: `Other Store ${counter}`,
        })
        const cart = await createCart()

        const res = await startSession(cart.collectionId, other.seller.id)

        expect(res.status).toEqual(400)
        expect(res.data.message).toContain("does not belong to this cart")
      })

      it("freezes the cart, then orders it once on the signed webhook", async () => {
        const { cartId, collectionId, paymentId, res } = await paying()

        expect(res.data.intent_url).toEqual(`upi://pay?tr=${paymentId}`)
        expect(res.data.android_intent_url).toContain("intent://pay?")

        const edit = await soft(addItem(cartId))
        expect([edit.status, edit.data.code]).toEqual([
          409,
          "CART_LOCKED_FOR_UPI",
        ])
        expect((await startSession(collectionId)).status).toEqual(409)
        const early = await soft(
          api.post(`/store/carts/${cartId}/complete`, {}, storeHeaders)
        )
        expect(early.status).toEqual(409)
        expect((await status(cartId)).status).toEqual("pending")

        capture(paymentId)
        expect((await webhook(paymentId, "wrong-secret")).status).toEqual(400)
        expect(await orderGroupsFor(cartId)).toHaveLength(0)

        const delivered = await webhook(paymentId)
        expect([delivered.status, delivered.data.outcome]).toEqual([
          200,
          "completed",
        ])
        const again = await webhook(paymentId)
        expect(again.data.outcome).toEqual("already_completed")

        const groups = await orderGroupsFor(cartId)
        expect(groups).toHaveLength(1)
        expect(await status(cartId)).toMatchObject({
          status: "paid",
          order_group_id: groups[0].id,
        })
        const completed = await api.post(
          `/store/carts/${cartId}/complete`,
          {},
          storeHeaders
        )
        expect(completed.data.order_group.id).toEqual(groups[0].id)

        const { data: payments } = await container
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({ entity: "payment", fields: ["id", "data"] })
        expect(
          payments.some(
            (p: { data?: { razorpay_payment_id?: string } }) =>
              p.data?.razorpay_payment_id === paymentId
          )
        ).toBe(true)
      })

      it("orders a second cart into its own order group", async () => {
        const first = await paying()
        capture(first.paymentId)
        await webhook(first.paymentId)

        const second = await paying()
        capture(second.paymentId)
        const delivered = await webhook(second.paymentId)

        expect(delivered.data.outcome).toEqual("completed")
        const [a] = await orderGroupsFor(first.cartId)
        const [b] = await orderGroupsFor(second.cartId)
        expect(b.id).toBeDefined()
        expect(b.id).not.toEqual(a.id)
      })

      it("completes a lost webhook from the reconciler", async () => {
        const { cartId, paymentId } = await paying()
        capture(paymentId)
        const upi = container.resolve(MercurModules.UPI_PAYMENT)
        const [row] = await upi.listUpiCheckouts({ cart_id: cartId })
        await upi.updateUpiCheckouts({
          id: row.id,
          last_intent_at: new Date(Date.now() - 4 * 60 * 1000),
        })

        const {
          reconcileUpiPayments,
        } = require("@mercurjs/core/workflows/upi-payment/reconcile")
        await reconcileUpiPayments(container)

        expect(await orderGroupsFor(cartId)).toHaveLength(1)
        expect((await status(cartId)).status).toEqual("paid")
      })

      it("lets the operator switch it on, find stuck carts and retry", async () => {
        await createAdminUser(dbConnection, adminHeaders, container)
        const { cartId, paymentId } = await paying()

        const listed = await api.get(
          `/admin/upi-checkouts?status=active`,
          adminHeaders
        )
        expect(listed.data.count).toEqual(1)
        expect(listed.data.upi_checkouts[0].attempts).toHaveLength(1)

        capture(paymentId)
        const retried = await api.post(
          `/admin/upi-checkouts/${cartId}/retry`,
          {},
          adminHeaders
        )
        expect(retried.data).toMatchObject({ outcome: "completed" })
        expect(await orderGroupsFor(cartId)).toHaveLength(1)

        const toggle = (body: Record<string, unknown>) =>
          soft(
            api.post(
              `/admin/sellers/${sellerId}/upi-intent`,
              body,
              adminHeaders
            )
          )
        expect((await toggle({})).status).toEqual(400)
        expect((await toggle({ enabled: false })).data).toMatchObject({
          upi_intent_enabled: false,
        })
        const cart = await createCart()
        await startSession(cart.collectionId)
        expect((await intent(cart.cartId)).data.code).toEqual("UPI_NOT_ENABLED")

        const on = await toggle({ enabled: true })
        expect(on.data).toMatchObject({ upi_intent_enabled: true })
        expect((await intent(cart.cartId)).status).toEqual(200)

        expect(
          (await soft(api.get(`/admin/upi-checkouts`, storeHeaders))).status
        ).toEqual(401)
      })

      it("releases the cart on cancel", async () => {
        const { cartId } = await paying()

        const cancelled = await api.post(
          `/store/carts/${cartId}/upi-intent/cancel`,
          {},
          storeHeaders
        )

        expect(cancelled.data.status).toEqual("cancelled")
        expect((await soft(addItem(cartId))).status).toEqual(200)
      })

      it("keeps another customer out", async () => {
        const { cartId } = await paying()
        const stranger = await createCustomerUser(container, {
          email: `upi-stranger-${++counter}@example.com`,
        })

        const res = await soft(
          api.get(`/store/carts/${cartId}/upi-intent/status`, {
            headers: {
              ...publishableHeaders.headers,
              ...stranger.headers.headers,
            },
          })
        )

        expect(res.status).toEqual(403)
        const anonymous = await soft(
          api.get(
            `/store/carts/${cartId}/upi-intent/status`,
            publishableHeaders
          )
        )
        expect(anonymous.status).toEqual(401)
      })
    })
  },
})
