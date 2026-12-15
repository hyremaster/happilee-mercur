import {
  matchSubscriptionsForRestock,
  type RestockedVariantLocation,
  type StockSubscriptionLike,
} from "../notify-back-in-stock"

describe("matchSubscriptionsForRestock", () => {
  const subs: StockSubscriptionLike[] = [
    {
      id: "stksub_1",
      seller_id: "sel_1",
      phone: "+919876543210",
      product_id: "prod_1",
      variant_id: "var_1",
      stock_location_id: "sloc_a",
      status: "active",
    },
    {
      id: "stksub_2",
      seller_id: "sel_1",
      phone: "+919876543211",
      product_id: "prod_1",
      variant_id: null,
      stock_location_id: null,
      status: "active",
    },
    {
      id: "stksub_3",
      seller_id: "sel_1",
      phone: "+919876543212",
      product_id: "prod_1",
      variant_id: "var_1",
      stock_location_id: "sloc_b",
      status: "active",
    },
    {
      id: "stksub_4",
      seller_id: "sel_1",
      phone: "+919876543213",
      product_id: "prod_1",
      variant_id: "var_1",
      stock_location_id: "sloc_a",
      status: "notified",
    },
  ]

  test("matches branch-specific and wildcard active subscriptions, skips wrong branch and already-notified", () => {
    const events: RestockedVariantLocation[] = [
      {
        seller_id: "sel_1",
        product_id: "prod_1",
        variant_id: "var_1",
        location_id: "sloc_a",
      },
    ]
    const matched = matchSubscriptionsForRestock(subs, events)
    expect(matched.map((m) => m.subscription.id)).toEqual([
      "stksub_1",
      "stksub_2",
    ])
  })

  test("does not match different variant when subscription specifies variant_id", () => {
    const events: RestockedVariantLocation[] = [
      {
        seller_id: "sel_1",
        product_id: "prod_1",
        variant_id: "var_2",
        location_id: "sloc_a",
      },
    ]
    const matched = matchSubscriptionsForRestock(subs, events)
    expect(matched.map((m) => m.subscription.id)).toEqual(["stksub_2"])
  })

  test("matches each subscription at most once even when multiple branches restock simultaneously", () => {
    const events: RestockedVariantLocation[] = [
      { seller_id: "sel_1", product_id: "prod_1", variant_id: "var_1", location_id: "sloc_a" },
      { seller_id: "sel_1", product_id: "prod_1", variant_id: "var_1", location_id: "sloc_b" },
    ]
    const matched = matchSubscriptionsForRestock(subs, events)
    expect(matched.map((m) => m.subscription.id)).toEqual([
      "stksub_1",
      "stksub_2",
      "stksub_3",
    ])
  })
})
