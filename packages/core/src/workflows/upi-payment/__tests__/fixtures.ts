import crypto from "crypto"

import { mock, spyOn } from "bun:test"
import type { MedusaContainer } from "@medusajs/framework/types"

/** Unit-test doubles: an in-memory container and a fake Razorpay API. */

export const deps = {
  assertCartReadyForOrder: mock(async () => {}),
  refreshActiveSlotHold: mock(async () => {}),
  runSplitCompletion: mock(async (): Promise<string | null> => null),
  recordMissingPayment: mock(async () => {}),
}

mock.module("../medusa-deps", () => deps)

type Row = Record<string, unknown> & { id: string }

function matches(row: Row, filters: Record<string, unknown>): boolean {
  return Object.entries(filters).every(([key, expected]) => {
    const value = row[key]
    if (Array.isArray(expected)) {
      return expected.includes(value)
    }
    if (expected && typeof expected === "object") {
      const { $lt, $gt } = expected as { $lt?: unknown; $gt?: unknown }
      const actual = new Date(value as string).getTime()
      if (value !== undefined && $lt instanceof Date) {
        return actual < $lt.getTime()
      }
      if (value !== undefined && $gt instanceof Date) {
        return actual > $gt.getTime()
      }
      return (value as number) < ($lt as number)
    }
    return value === expected
  })
}

function table(prefix: string) {
  const rows: Row[] = []
  let next = 0
  return {
    rows,
    list: async (filters: Record<string, unknown> = {}) =>
      rows
        .filter((r) => matches(r, filters))
        // newest first, which is the only order the code asks attempts for
        .sort((a, b) => Number(b.seq) - Number(a.seq))
        .map((r) => ({ ...r })),
    create: async (data: Record<string, unknown>) => {
      next += 1
      const row: Row = {
        completion_attempts: 0,
        captured_payment_id: null,
        order_group_id: null,
        razorpay_payment_id: null,
        intent_url: null,
        created_at: new Date(),
        ...data,
        id: `${prefix}_${next}`,
        seq: next,
      }
      rows.push(row)
      return { ...row }
    },
    update: async (data: Record<string, unknown>) => {
      const row = rows.find((r) => r.id === data.id)
      if (!row) {
        throw new Error(`no row ${String(data.id)}`)
      }
      Object.assign(row, data)
      return { ...row }
    },
  }
}

export const KEYS = { key_id: "rzp_test_key", key_secret: "rzp_test_secret" }
export const WEBHOOK_SECRET = "unit-test-webhook-secret"

export function buildWorld() {
  const checkouts = table("upichk")
  const attempts = table("upiatt")
  const locks = new Map<string, string>()

  const state = {
    sellerIds: ["sel_1"],
    cart: {
      id: "cart_1",
      customer_id: "cus_1",
      email: "shopper@example.com",
      total: 250,
      currency_code: "inr",
      completed_at: null as string | null,
      customer: {
        email: "shopper@example.com",
        phone: "+91 90000 00000",
        has_account: true,
      },
      shipping_address: null,
      payment_collection: {
        payment_sessions: [
          {
            id: "payses_1",
            provider_id: "pp_razorpay_razorpay",
            status: "pending",
            data: {
              order_id: "order_rzp_1",
              key_id: KEYS.key_id,
              amount: 25000,
              currency: "INR",
              seller_id: "sel_1",
            },
          },
        ],
        payments: [] as { payment_session_id: string }[],
      },
    },
    gateway: {
      id: "spgw_1",
      is_active: true,
      credentials: { ...KEYS, webhook_secret: WEBHOOK_SECRET },
      metadata: { upi_intent_enabled: true } as Record<string, unknown>,
    },
    orderGroups: [] as { id: string; cart_id: string }[],
    payments: [] as { id: string; data: Record<string, unknown> }[],
  }

  const logger = {
    info: mock(() => {}),
    warn: mock(() => {}),
    error: mock(() => {}),
  }

  const registry: Record<string, unknown> = {
    logger,
    locking: {
      acquire: async (key: string, { ownerId }: { ownerId: string }) => {
        if (locks.has(key)) {
          throw new Error("locked")
        }
        locks.set(key, ownerId)
      },
      release: async (key: string) => {
        locks.delete(key)
      },
    },
    upi_payment: {
      listUpiCheckouts: checkouts.list,
      createUpiCheckouts: checkouts.create,
      updateUpiCheckouts: checkouts.update,
      listUpiPaymentAttempts: attempts.list,
      createUpiPaymentAttempts: attempts.create,
      updateUpiPaymentAttempts: attempts.update,
    },
    marketplace_profile: {
      listStorePaymentGateways: async () => [state.gateway],
    },
    query: {
      graph: async ({ entity }: { entity: string }) => {
        if (entity === "cart") {
          return {
            data: [
              {
                ...state.cart,
                items: state.sellerIds.map((id) => ({
                  variant: { product: { seller: { id } } },
                })),
              },
            ],
          }
        }
        if (entity === "order_group") {
          return { data: state.orderGroups }
        }
        return { data: state.payments }
      },
    },
  }

  const razorpay = {
    order: {
      id: "order_rzp_1",
      amount: 25000,
      currency: "INR",
      status: "created",
    },
    orderPayments: [] as Record<string, unknown>[],
    payments: new Map<string, Record<string, unknown>>(),
    createError: null as { status: number; description: string } | null,
    created: [] as Record<string, unknown>[],
  }

  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status })

  spyOn(globalThis, "fetch").mockImplementation((async (
    input: string | URL | Request,
    init?: RequestInit
  ) => {
    const path = String(input).replace("https://api.razorpay.com/v1", "")
    if (path === "/payments/create/upi") {
      if (razorpay.createError) {
        return reply(
          { error: { description: razorpay.createError.description } },
          razorpay.createError.status
        )
      }
      razorpay.created.push(JSON.parse(String(init?.body)))
      const n = razorpay.created.length
      return reply({
        razorpay_payment_id: `pay_${n}`,
        link: `upi://pay?tr=${n}`,
      })
    }
    if (path.startsWith("/payments/")) {
      return reply(razorpay.payments.get(path.split("/")[2]) ?? {})
    }
    if (path.endsWith("/payments")) {
      return reply({ items: razorpay.orderPayments })
    }
    return reply(razorpay.order)
  }) as typeof fetch)

  const container = {
    resolve: (key: string) => {
      if (!(key in registry)) {
        throw new Error(`not registered: ${key}`)
      }
      return registry[key]
    },
  } as unknown as MedusaContainer

  /** A captured UPI payment on the cart's Razorpay order. */
  const capture = (id = "pay_1", patch: Record<string, unknown> = {}) => {
    const payment = {
      id,
      amount: 25000,
      currency: "INR",
      status: "captured",
      order_id: "order_rzp_1",
      notes: { flow: "s2s_upi" },
      ...patch,
    }
    razorpay.payments.set(id, payment)
    razorpay.orderPayments.push(payment)
    return payment
  }

  /** A checkout frozen for `cart_1`, as left by a successful intent call. */
  const freeze = async (patch: Record<string, unknown> = {}) =>
    checkouts.create({
      cart_id: "cart_1",
      customer_id: "cus_1",
      seller_id: "sel_1",
      payment_session_id: "payses_1",
      razorpay_order_id: "order_rzp_1",
      key_id: KEYS.key_id,
      amount: 25000,
      currency_code: "INR",
      email: "shopper@example.com",
      contact: "+91 90000 00000",
      status: "active",
      last_intent_at: new Date(),
      last_reconciled_at: new Date(),
      ...patch,
    })

  /** Make the split completion succeed: the cart gets its order group. */
  const completionSucceeds = () =>
    deps.runSplitCompletion.mockImplementation(async () => {
      state.cart.completed_at = new Date().toISOString()
      state.orderGroups.push({ id: "og_1", cart_id: "cart_1" })
      return null
    })

  return {
    container,
    state,
    razorpay,
    checkouts,
    attempts,
    locks,
    logger,
    capture,
    freeze,
    completionSucceeds,
  }
}

export function sign(body: unknown, secret = WEBHOOK_SECRET) {
  const rawBody = JSON.stringify(body)
  return {
    rawBody,
    body,
    signature: crypto.createHmac("sha256", secret).update(rawBody).digest("hex"),
  }
}

export function resetDeps() {
  for (const fn of Object.values(deps)) {
    fn.mockReset()
  }
  deps.assertCartReadyForOrder.mockImplementation(async () => {})
  deps.refreshActiveSlotHold.mockImplementation(async () => {})
  deps.runSplitCompletion.mockImplementation(async () => null)
  deps.recordMissingPayment.mockImplementation(async () => {})
}
