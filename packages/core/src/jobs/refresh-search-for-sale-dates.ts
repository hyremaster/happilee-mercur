import { MedusaContainer } from "@medusajs/framework/types"

import { refreshSearchForSaleDates, SALE_DATES_JOB_EVERY_MINUTES } from "../workflows/store-pricing"

/**
 * Search shows each product's price, MRP and discount. A scheduled sale that
 * starts or ends changes those without any edit, so every few minutes the
 * products of sales that just started or ended are re-indexed.
 */
export default async function refreshSearchForSaleDatesJob(container: MedusaContainer) {
  await refreshSearchForSaleDates(container, new Date())
}

export const config = {
  name: "refresh-search-for-sale-dates",
  schedule: `*/${SALE_DATES_JOB_EVERY_MINUTES} * * * *`,
}
