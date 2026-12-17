export * from "./create-store-fulfillment-options"

import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  cancelOrderWorkflow,
  markOrderFulfillmentAsDeliveredWorkflow,
} from "@medusajs/medusa/core-flows"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  MercurModules,
  StoreOnboardingDraftStatus,
  StoreOrderStatusType,
  StorePaymentGatewayType,
} from "@mercurjs/types"
import type {
  CreateStoreProfileDTO,
  CreateStoreOrderStatusDTO,
  CreateStoreOrderStatusEventDTO,
  CreateStoreLocationDetailDTO,
  CreateStoreDeliveryAreaDTO,
  StorePaymentGatewayCredentials,
} from "@mercurjs/types"

import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"
import {
  keepOperatorUpiSettings,
  prepareRazorpayGatewayForSave,
} from "../../../api/vendor/store-onboarding/helpers"
import { assertTransitionAllowed } from "../utils/order-status-transitions"
import { resolveOrderStoreStatusContext } from "../utils/resolve-order-store-status"

export const createStoreProfileStep = createStep(
  "create-store-profile",
  async (input: CreateStoreProfileDTO, { container }) => {
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const created = await service.createStoreProfiles(input)
    return new StepResponse(created, created.id)
  },
  async (id, { container }) => {
    if (!id) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    await service.deleteStoreProfiles(id)
  }
)

export const createStoreOrderStatusesStep = createStep(
  "create-store-order-statuses",
  async (input: CreateStoreOrderStatusDTO[], { container }) => {
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const created = await service.createStoreOrderStatuses(input)
    return new StepResponse(
      created,
      created.map((s) => s.id)
    )
  },
  async (ids, { container }) => {
    if (!ids?.length) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    await service.deleteStoreOrderStatuses(ids)
  }
)

type FinalizeStoreExtrasInput = {
  store_profile_id: string
  payment?: {
    online_enabled?: boolean
    payment_provider_id?: string | null
    cod_enabled?: boolean
    cod_min_amount?: number | null
    cod_max_amount?: number | null
    currency_code?: string | null
  } | null
  order_statuses?: Omit<CreateStoreOrderStatusDTO, "store_profile_id">[] | null
}

/**
 * Apply the store_profile's child data during draft submit: upsert the 1:1
 * payment config and (optionally) replace the seeded order statuses. No own
 * compensation needed — if a later step fails, createStoreProfileStep's
 * compensation deletes the store_profile and cascades to these children.
 */
export const finalizeStoreExtrasStep = createStep(
  "finalize-store-extras",
  async (input: FinalizeStoreExtrasInput, { container }) => {
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )

    if (input.payment) {
      const [existing] = await service.listStorePaymentConfigs({
        store_profile_id: input.store_profile_id,
      })
      if (existing) {
        await service.updateStorePaymentConfigs({
          id: existing.id,
          ...input.payment,
        })
      } else {
        await service.createStorePaymentConfigs({
          store_profile_id: input.store_profile_id,
          ...input.payment,
        })
      }
    }

    if (input.order_statuses?.length) {
      const existing = await service.listStoreOrderStatuses({
        store_profile_id: input.store_profile_id,
      })
      if (existing.length) {
        await service.deleteStoreOrderStatuses(existing.map((e) => e.id))
      }
      await service.createStoreOrderStatuses(
        input.order_statuses.map((s) => ({
          ...s,
          store_profile_id: input.store_profile_id,
        }))
      )
    }

    return new StepResponse(null)
  }
)

export const createStoreLocationDetailsStep = createStep(
  "create-store-location-details",
  async (input: CreateStoreLocationDetailDTO[], { container }) => {
    if (!input.length) {
      return new StepResponse([], [])
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const created = await service.createStoreLocationDetails(input)
    return new StepResponse(
      created,
      created.map((d) => d.id)
    )
  },
  async (ids, { container }) => {
    if (!ids?.length) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    await service.deleteStoreLocationDetails(ids)
  }
)

export const createStoreDeliveryAreasStep = createStep(
  "create-store-delivery-areas",
  async (input: CreateStoreDeliveryAreaDTO[], { container }) => {
    if (!input.length) {
      return new StepResponse([], [])
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const created = await service.createStoreDeliveryAreas(input)
    return new StepResponse(
      created,
      created.map((a) => a.id)
    )
  },
  async (ids, { container }) => {
    if (!ids?.length) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    await service.deleteStoreDeliveryAreas(ids)
  }
)

type CreatePaymentGatewayInput = {
  seller_id: string
  gateway: StorePaymentGatewayType
  label: string
  is_active?: boolean
  credentials: StorePaymentGatewayCredentials
  metadata?: Record<string, unknown> | null
}

/**
 * Materialize a store's payment-gateway accounts (many-of-same-type) on draft
 * submit. Draft submit targets a freshly-created store, so this create-alls the
 * rows (no upsert needed). Enforces the single-active invariant within the
 * batch: at most the first `is_active` entry per gateway type stays active.
 * No-op when the draft carried no gateways.
 */
export const createStorePaymentGatewaysStep = createStep(
  "create-store-payment-gateways",
  async (input: CreatePaymentGatewayInput[], { container }) => {
    if (!input.length) {
      return new StepResponse([], [])
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )

    const seenActive = new Set<string>()
    // Gateways in one submit can share a Razorpay account (one webhook secret).
    const batchSecrets = new Map<string, string>()
    const rows: {
      seller_id: string
      gateway: CreatePaymentGatewayInput["gateway"]
      label: string
      is_active: boolean
      credentials: CreatePaymentGatewayInput["credentials"]
      metadata: Record<string, unknown> | null
    }[] = []
    for (const g of input) {
      let isActive = g.is_active ?? false
      if (isActive) {
        if (seenActive.has(g.gateway)) {
          isActive = false
        } else {
          seenActive.add(g.gateway)
        }
      }
      // Register the Razorpay webhook (best-effort: a Razorpay outage must not
      // block creating the store; the secret is kept for a later save).
      const prepared = await prepareRazorpayGatewayForSave(
        service,
        g.gateway,
        g.credentials as Record<string, unknown>,
        { batchSecrets, bestEffort: true }
      )
      rows.push({
        seller_id: g.seller_id,
        gateway: g.gateway,
        label: g.label,
        is_active: isActive,
        ...keepOperatorUpiSettings(undefined, {
          credentials:
            prepared.credentials as CreatePaymentGatewayInput["credentials"],
          metadata: Object.keys(prepared.metadata).length
            ? { ...(g.metadata ?? {}), ...prepared.metadata }
            : g.metadata ?? null,
        }),
      })
    }

    const created = await service.createStorePaymentGateways(rows)
    return new StepResponse(
      created,
      created.map((g) => g.id)
    )
  },
  async (ids, { container }) => {
    if (!ids?.length) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    await service.deleteStorePaymentGateways(ids)
  }
)

export const markDraftSubmittedStep = createStep(
  "mark-draft-submitted",
  async (input: { draft_id: string; seller_id: string }, { container }) => {
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const before = await service.retrieveStoreOnboardingDraft(input.draft_id)
    await service.updateStoreOnboardingDrafts({
      id: input.draft_id,
      status: StoreOnboardingDraftStatus.SUBMITTED,
      submitted_seller_id: input.seller_id,
    })
    return new StepResponse(input.draft_id, {
      id: input.draft_id,
      prev_status: before.status as StoreOnboardingDraftStatus,
      prev_seller: before.submitted_seller_id,
    })
  },
  async (rollback, { container }) => {
    if (!rollback) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    await service.updateStoreOnboardingDrafts({
      id: rollback.id,
      status: rollback.prev_status,
      submitted_seller_id: rollback.prev_seller,
    })
  }
)

/**
 * Guard: the requested status must be a valid next move from the order's current
 * marketplace status given the store's active status config. Read-only.
 */
export const validateOrderStatusTransitionStep = createStep(
  "validate-order-status-transition",
  async (
    input: {
      seller_id: string
      order_id: string
      status: StoreOrderStatusType
    },
    { container }
  ) => {
    const ctx = await resolveOrderStoreStatusContext(
      container,
      input.seller_id,
      input.order_id
    )
    assertTransitionAllowed(ctx.statuses, ctx.current, input.status, ctx.fulfillment_type)
    return new StepResponse({ current: ctx.current })
  }
)

/** Append one row to the order's marketplace status history. */
export const createStoreOrderStatusEventStep = createStep(
  "create-store-order-status-event",
  async (input: CreateStoreOrderStatusEventDTO, { container }) => {
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const [created] = await service.createStoreOrderStatusEvents([input])
    return new StepResponse(created, created.id)
  },
  async (id, { container }) => {
    if (!id) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    await service.deleteStoreOrderStatusEvents(id)
  }
)

/**
 * Upsert the order's 1:1 marketplace extension row, keeping `current_status` in
 * sync with the latest history event. This is the denormalized read model for
 * list/filter views ("my orders by status") — one indexed row per order, no
 * history scan. Compensation restores the previous status, or deletes the row
 * if this call created it.
 */
export const upsertOrderExtensionStep = createStep(
  "upsert-order-extension",
  async (
    input: {
      order_id: string
      seller_id: string
      status: StoreOrderStatusType
    },
    { container }
  ) => {
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const [existing] = await service.listOrderExtensions({
      order_id: input.order_id,
    })

    type OrderExtensionRollback = {
      id: string
      created: boolean
      prev_status: StoreOrderStatusType | null
    }

    if (existing) {
      await service.updateOrderExtensions({
        id: existing.id,
        current_status: input.status,
      })
      return new StepResponse<null, OrderExtensionRollback>(null, {
        id: existing.id,
        created: false,
        prev_status: existing.current_status as StoreOrderStatusType,
      })
    }

    const created = await service.createOrderExtensions({
      order_id: input.order_id,
      seller_id: input.seller_id,
      current_status: input.status,
    })
    return new StepResponse<null, OrderExtensionRollback>(null, {
      id: created.id,
      created: true,
      prev_status: null,
    })
  },
  async (rollback, { container }) => {
    if (!rollback) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    if (rollback.created) {
      await service.deleteOrderExtensions(rollback.id)
    } else if (rollback.prev_status) {
      await service.updateOrderExtensions({
        id: rollback.id,
        current_status: rollback.prev_status,
      })
    }
  }
)

/**
 * Create the 1:1 extension rows for newly placed orders, recording which branch
 * fulfils each one. Status starts at order_placed; `upsertOrderExtensionStep`
 * then only moves `current_status`.
 */
export const createOrderExtensionsStep = createStep(
  "create-order-extensions",
  async (
    input: {
      order_id: string
      seller_id: string
      fulfilment_location_id: string | null
      slot_key?: string | null
      slot_start?: Date | string | null
      slot_end?: Date | string | null
      promise_type?: string | null
    }[],
    { container }
  ) => {
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const created = await service.createOrderExtensions(
      input.map((row) => ({
        order_id: row.order_id,
        seller_id: row.seller_id,
        fulfilment_location_id: row.fulfilment_location_id,
        slot_key: row.slot_key ?? null,
        slot_start: row.slot_start ? new Date(row.slot_start) : null,
        slot_end: row.slot_end ? new Date(row.slot_end) : null,
        promise_type: row.promise_type ?? null,
        current_status: StoreOrderStatusType.ORDER_PLACED,
      }))
    )
    return new StepResponse(null, created.map((row) => row.id))
  },
  async (ids, { container }) => {
    if (!ids?.length) {
      return
    }
    await container
      .resolve<MarketplaceProfileModuleService>(MercurModules.MARKETPLACE_PROFILE)
      .deleteOrderExtensions(ids)
  }
)

/**
 * Sync key marketplace transitions into Medusa's native order state:
 *   - `cancelled` → cancel the Medusa order.
 *   - `delivered` → mark every not-yet-delivered fulfillment as delivered.
 * Other statuses are marketplace-only and touch nothing. No compensation: these
 * native transitions are not cleanly reversible and this is the final step.
 */
export const syncMedusaOrderStateStep = createStep(
  "sync-medusa-order-state",
  async (
    input: {
      order_id: string
      seller_id: string
      status: StoreOrderStatusType
    },
    { container }
  ) => {
    if (input.status === StoreOrderStatusType.CANCELLED) {
      await cancelOrderWorkflow(container).run({
        input: { order_id: input.order_id, canceled_by: input.seller_id },
      })
    } else if (input.status === StoreOrderStatusType.DELIVERED) {
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const {
        data: [order],
      } = await query.graph({
        entity: "order",
        fields: [
          "id",
          "fulfillments.id",
          "fulfillments.delivered_at",
          "fulfillments.canceled_at",
        ],
        filters: { id: input.order_id },
      })

      const fulfillments = (order?.fulfillments ?? []) as Array<{
        id: string
        delivered_at: Date | null
        canceled_at: Date | null
      }>

      for (const fulfillment of fulfillments) {
        if (fulfillment.delivered_at || fulfillment.canceled_at) {
          continue
        }
        await markOrderFulfillmentAsDeliveredWorkflow(container).run({
          input: { orderId: input.order_id, fulfillmentId: fulfillment.id },
        })
      }
    }

    return new StepResponse(null)
  }
)

export const upsertMemberProfileStep = createStep(
  "upsert-member-profile",
  async (input: { member_id: string; handle: string }, { container }) => {
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    const [existing] = await service.listMemberProfiles({
      member_id: input.member_id,
    })

    if (existing) {
      const updated = await service.updateMemberProfiles({
        id: existing.id,
        handle: input.handle,
      })
      return new StepResponse(updated, { id: existing.id, created: false })
    }

    const created = await service.createMemberProfiles({
      member_id: input.member_id,
      handle: input.handle,
    })
    return new StepResponse(created, { id: created.id, created: true })
  },
  async (rollback, { container }) => {
    if (!rollback?.created) {
      return
    }
    const service = container.resolve<MarketplaceProfileModuleService>(
      MercurModules.MARKETPLACE_PROFILE
    )
    await service.deleteMemberProfiles(rollback.id)
  }
)
