import {
  addToCartWorkflow,
  createCartWorkflow,
  updateLineItemInCartWorkflow,
} from "@medusajs/medusa/core-flows"

import { assertBranchStockForCart } from "../routing/utils/assert-branch-stock"
import {
  assertSaleRulesForCartChange,
  assertSaleRulesForNewCart,
} from "../sale-rules/utils/assert-sale-rules"
import { assertVariantsAvailable } from "../variant-availability/steps/validate-variants-available"

type ItemInput = { variant_id?: string | null; quantity?: number | string }

// Block vendor-marked unavailable variants from entering a cart. Completion is
// guarded separately in the store cart complete route, which covers items that
// became unavailable after they were added.
//
// Also (FR-CAT-008): with an address on the cart, an item only goes in (or
// grows) when a branch serving that address has enough of it.
//
// And (FR-CART-004): product quantity limits. Medusa allows one handler per
// hook, so all checks live here.

const withVariant = (items: ItemInput[]) =>
  items
    .filter((item): item is ItemInput & { variant_id: string } => !!item.variant_id)
    .map((item) => ({ variant_id: item.variant_id, quantity: Number(item.quantity ?? 1) }))

createCartWorkflow.hooks.validate(async ({ input }, { container }) => {
  const items = ((input as { items?: ItemInput[] }).items ?? []) as ItemInput[]
  await assertVariantsAvailable(
    container,
    items.map((i) => i.variant_id)
  )
  await assertSaleRulesForNewCart(container, withVariant(items))
})

addToCartWorkflow.hooks.validate(async ({ input, cart }, { container }) => {
  const { cart_id, items = [] } = input as { cart_id?: string; items?: ItemInput[] }
  await assertVariantsAvailable(
    container,
    items.map((i) => i.variant_id)
  )

  const cartId = (cart as { id?: string } | undefined)?.id ?? cart_id
  if (cartId) {
    const added = withVariant(items).map((item) => ({ kind: "add" as const, ...item }))
    await assertSaleRulesForCartChange(container, cartId, added)
    await assertBranchStockForCart(container, cartId, added)
  }
})

updateLineItemInCartWorkflow.hooks.validate(
  async ({ input, cart }, { container }) => {
    const { item_id, update } = input as {
      item_id: string
      update?: { quantity?: number | string }
    }
    const item = (
      (cart as {
        items?: { id: string; variant_id?: string | null; quantity: number | string }[]
      }).items ?? []
    ).find((i) => i.id === item_id)

    if (item && update?.quantity !== undefined && Number(update.quantity) > 0) {
      await assertSaleRulesForCartChange(container, (cart as { id: string }).id, [
        { kind: "set", line_item_id: item_id, quantity: Number(update.quantity) },
      ])
    }

    // Lowering the quantity of an unavailable item is always allowed; only
    // adding more of it is blocked.
    if (
      !item ||
      update?.quantity === undefined ||
      Number(update.quantity) <= Number(item.quantity)
    ) {
      return
    }

    await assertVariantsAvailable(container, [item.variant_id])
    await assertBranchStockForCart(container, (cart as { id: string }).id, [
      { kind: "set", line_item_id: item_id, quantity: Number(update.quantity) },
    ])
  }
)
