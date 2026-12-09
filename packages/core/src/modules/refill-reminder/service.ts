import { EntityManager } from "@medusajs/framework/mikro-orm/knex"
import { Context } from "@medusajs/framework/types"
import { InjectManager, MedusaContext, MedusaService } from "@medusajs/framework/utils"
import { RefillDispatchStatus } from "@mercurjs/types"

import {
  CustomerReminderPreference,
  RefillDispatch,
  RefillItem,
  RefillReminderConfig,
  RefillSchedule,
} from "./models"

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
}

export default RefillReminderModuleService
