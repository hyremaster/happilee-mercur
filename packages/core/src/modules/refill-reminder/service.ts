import { EntityManager } from "@medusajs/framework/mikro-orm/knex"
import { Context } from "@medusajs/framework/types"
import { InjectManager, InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils"
import { RefillDispatchStatus } from "@mercurjs/types"

import {
  CustomerReminderPreference,
  RefillDispatch,
  RefillItem,
  RefillReminderConfig,
  RefillSchedule,
} from "./models"

/** RefillReminderConfig's JSON columns. */
const CONFIG_JSON_FIELDS = ["excluded_attributes", "excluded_location_ids", "last_run"] as const

type ConfigUpdate = { id: string } & Record<string, unknown>

class RefillReminderModuleService extends MedusaService({
  RefillReminderConfig,
  RefillItem,
  RefillSchedule,
  RefillDispatch,
  CustomerReminderPreference,
}) {
  /**
   * Moves the given reminders from `pending` to `sending` in one conditional
   * update and returns the ids this call got. A reminder another server
   * claimed first is left out, so two servers never send the same one, with
   * or without a shared lock.
   */
  @InjectManager()
  async claimPendingRefillDispatches(
    ids: string[],
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<string[]> {
    if (!ids.length || !sharedContext.manager) {
      return []
    }
    const knex = sharedContext.manager.getKnex()
    const rows: { id: string }[] = await knex("refill_dispatch")
      .whereIn("id", ids)
      .where("status", RefillDispatchStatus.PENDING)
      .whereNull("deleted_at")
      .update({
        status: RefillDispatchStatus.SENDING,
        attempts: knex.raw("attempts + 1"),
        updated_at: knex.fn.now(),
      })
      .returning("id")
    return rows.map((row) => row.id)
  }

  /**
   * Updates a store's config, replacing its JSON columns instead of merging
   * them. Medusa merges JSON on update, so a key missing from the new value
   * (a removed exclusion, a skip reason that no longer applies) would stay.
   */
  @InjectTransactionManager()
  async replaceRefillReminderConfig(
    data: ConfigUpdate,
    @MedusaContext() sharedContext: Context<EntityManager> = {}
  ): Promise<void> {
    type UpdateInput = Parameters<RefillReminderModuleService["updateRefillReminderConfigs"]>[0]
    const cleared = Object.fromEntries(CONFIG_JSON_FIELDS.filter((field) => field in data).map((field) => [field, null]))
    if (Object.keys(cleared).length) {
      await this.updateRefillReminderConfigs({ id: data.id, ...cleared } as unknown as UpdateInput, sharedContext)
    }
    await this.updateRefillReminderConfigs(data as unknown as UpdateInput, sharedContext)
  }
}

export default RefillReminderModuleService
