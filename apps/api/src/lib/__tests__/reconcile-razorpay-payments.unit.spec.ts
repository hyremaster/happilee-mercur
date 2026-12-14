import reconcileRazorpayPayments from "../../jobs/reconcile-razorpay-payments"

const run = jest.fn()
const assertPaymentSessionSeller = jest.fn()

jest.mock("@mercurjs/core/workflows", () => ({
  completeCartWithSplitOrdersWorkflow: () => ({
    run: (...args: unknown[]) => run(...args),
  }),
  assertPaymentSessionSeller: (...args: unknown[]) =>
    assertPaymentSessionSeller(...args),
}))

type Setup = {
  completedOnRecheck?: boolean
  upiCheckout?: boolean
}

function buildContainer({
  completedOnRecheck = false,
  upiCheckout = false,
}: Setup = {}) {
  const cart = {
    id: "cart_1",
    completed_at: null,
    payment_collection: {
      payment_sessions: [
        {
          provider_id: "pp_razorpay_razorpay",
          status: "pending",
          data: { order_id: "order_rzp_1", seller_id: "sel_1" },
        },
      ],
    },
  }

  const query = {
    graph: jest.fn(async ({ entity, filters }) => {
      if (entity === "order_group") {
        // The repository ignores a cart_id filter and returns every group.
        return { data: [{ id: "og_unrelated" }] }
      }
      if (filters.id) {
        return {
          data: [
            {
              id: "cart_1",
              completed_at: completedOnRecheck ? "2026-01-01" : null,
            },
          ],
        }
      }
      return { data: [cart] }
    }),
  }

  const registry: Record<string, unknown> = {
    query,
    upi_payment: {
      listUpiCheckouts: jest.fn(async () => (upiCheckout ? [{}] : [])),
    },
    __pg_connection__: {
      raw: jest.fn(async () => ({
        rows: [{ credentials: { key_id: "key", key_secret: "secret" } }],
      })),
    },
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  }

  return {
    resolve: (key: string) => registry[key],
  } as unknown as Parameters<typeof reconcileRazorpayPayments>[0]
}

describe("reconcile-razorpay-payments", () => {
  beforeEach(() => {
    run.mockReset().mockResolvedValue({ errors: [] })
    assertPaymentSessionSeller.mockReset().mockResolvedValue(undefined)
    jest.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ amount_paid: 10000 }),
    } as Response)
  })

  afterEach(() => jest.restoreAllMocks())

  it("completes a paid cart even when other order groups exist", async () => {
    await reconcileRazorpayPayments(buildContainer())

    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ input: { cart_id: "cart_1" } })
    )
  })

  it("skips a cart that was completed since the scan", async () => {
    await reconcileRazorpayPayments(
      buildContainer({ completedOnRecheck: true })
    )

    expect(run).not.toHaveBeenCalled()
  })

  it("leaves a UPI intent cart to the UPI job", async () => {
    await reconcileRazorpayPayments(buildContainer({ upiCheckout: true }))

    expect(run).not.toHaveBeenCalled()
  })

  it("does not complete a cart paid into another store's account", async () => {
    assertPaymentSessionSeller.mockRejectedValue(new Error("wrong store"))

    await reconcileRazorpayPayments(buildContainer())

    expect(run).not.toHaveBeenCalled()
  })
})
