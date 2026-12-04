import { MedusaError } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import { DeliverySlotPromiseType, MercurModules } from "@mercurjs/types"

import { DeliverySlotModuleService } from "../../../modules/delivery-slot"

export type ReleaseDeliverySlotHoldStepInput =
  | { cart_id: string; expired_before?: never }
  | { cart_id?: never; expired_before?: Date | string }

type DeletedHoldSnapshot = {
  slot_key: string
  stock_location_id: string
  cart_id: string
  starts_at: Date | null
  ends_at: Date | null
  promise_type: DeliverySlotPromiseType
  expires_at: Date
}

const toDate = (value: Date | string, field: string): Date => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid timestamp for "${field}".`
    )
  }
  return date
}

/**
 * Deletes either a single cart's hold or every hold expired at/before
 * `expired_before`. Compensation restores deleted rows.
 */
export const releaseDeliverySlotHoldStep = createStep(
  "release-delivery-slot-hold",
  async (input: ReleaseDeliverySlotHoldStepInput, { container }) => {
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )

    const rows =
      "cart_id" in input && input.cart_id
        ? await service.listSlotHolds({ cart_id: input.cart_id }, { take: null })
        : await service.listSlotHolds(
            {
              expires_at: {
                $lte: input.expired_before
                  ? toDate(input.expired_before, "expired_before")
                  : new Date(),
              },
            },
            { take: null }
          )

    if (!rows.length) {
      return new StepResponse<{ released: number }, DeletedHoldSnapshot[]>(
        { released: 0 },
        []
      )
    }

    const snapshots: DeletedHoldSnapshot[] = rows.map((row) => ({
      slot_key: row.slot_key,
      stock_location_id: row.stock_location_id,
      cart_id: row.cart_id,
      starts_at: row.starts_at ? toDate(row.starts_at, "starts_at") : null,
      ends_at: row.ends_at ? toDate(row.ends_at, "ends_at") : null,
      promise_type: row.promise_type as DeliverySlotPromiseType,
      expires_at: toDate(row.expires_at, "expires_at"),
    }))

    await service.deleteSlotHolds(rows.map((r) => r.id))

    return new StepResponse<{ released: number }, DeletedHoldSnapshot[]>(
      { released: rows.length },
      snapshots
    )
  },
  async (snapshots, { container }) => {
    if (!snapshots?.length) {
      return
    }
    const service = container.resolve<DeliverySlotModuleService>(
      MercurModules.DELIVERY_SLOT
    )
    await service.createSlotHolds(snapshots)
  }
)
