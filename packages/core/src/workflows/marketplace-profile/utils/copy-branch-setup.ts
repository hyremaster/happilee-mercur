import { MedusaContainer } from "@medusajs/framework/types"
import { MercurModules } from "@mercurjs/types"

import type { DeliverySlotModuleService } from "../../../modules/delivery-slot"
import type MarketplaceProfileModuleService from "../../../modules/marketplace-profile/service"

/**
 * Give a new branch another branch's opening hours, packing time, express
 * (within 12 hours) capacity and weekly slot templates. Delivery areas and
 * date exceptions are left out: they belong to where a branch is and to one
 * branch's calendar.
 */
export async function copyBranchSetup(
  container: MedusaContainer,
  fromLocationId: string,
  toLocationId: string
): Promise<{ templates: number }> {
  const profile = container.resolve<MarketplaceProfileModuleService>(
    MercurModules.MARKETPLACE_PROFILE
  )
  const slots = container.resolve<DeliverySlotModuleService>(MercurModules.DELIVERY_SLOT)

  const [[source], [target], templates] = await Promise.all([
    profile.listStoreLocationDetails({ stock_location_id: fromLocationId }, { take: 1 }),
    profile.listStoreLocationDetails({ stock_location_id: toLocationId }, { take: 1 }),
    slots.listSlotTemplates({ stock_location_id: fromLocationId }, { take: null }),
  ])

  if (source) {
    const settings = {
      opening_hours: source.opening_hours ?? null,
      timezone: source.timezone,
      prep_minutes: source.prep_minutes,
      within12h_capacity: source.within12h_capacity ?? null,
    }
    if (target) {
      await profile.updateStoreLocationDetails({ id: target.id, ...settings })
    } else {
      await profile.createStoreLocationDetails({ stock_location_id: toLocationId, ...settings })
    }
  }

  if (templates.length) {
    await slots.createSlotTemplates(
      templates.map((t) => ({
        stock_location_id: toLocationId,
        weekday: t.weekday,
        start_time: t.start_time,
        end_time: t.end_time,
        cutoff_minutes: t.cutoff_minutes,
        capacity: t.capacity,
        type: t.type,
        is_active: t.is_active,
      }))
    )
  }

  return { templates: templates.length }
}
