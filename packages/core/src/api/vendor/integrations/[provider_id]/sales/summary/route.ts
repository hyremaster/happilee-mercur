import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  HttpTypes,
  IntegrationCapability,
  IntegrationSyncRunDTO,
  IntegrationSyncStream,
} from "@mercurjs/types"

import { addDays, istDate } from "../../../../../../workflows/integration"
import { assertCapability, latestSyncRun, resolveIntegrationService } from "../../../helpers"

const STREAMS = [
  IntegrationSyncStream.SALES,
  IntegrationSyncStream.SALES_RESYNC,
  IntegrationSyncStream.SALES_BACKFILL,
]

// GET /vendor/integrations/:provider_id/sales/summary?days=30 — walk-in sales
// coverage over this store's staged POS bills: bills per day and per outlet,
// and how many carry a reachable mobile number. Counts only; no names, phones
// or bills leave this route.
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.VendorIntegrationSalesSummaryResponse>
) => {
  const sellerId = req.seller_context!.seller_id
  const providerId = req.params.provider_id
  const service = resolveIntegrationService(req.scope)

  assertCapability(service, providerId, IntegrationCapability.SALES, "sales")

  const days = Number(req.validatedQuery.days ?? 30)
  const fromDate = addDays(istDate(new Date()), -(days - 1))
  const scope = { seller_id: sellerId, provider_id: providerId }

  const counts = await service.summarizeExternalSales(scope, fromDate, days)

  const locations = (await service.listIntegrationLocations(scope, {
    select: ["external_id", "name"],
    take: null,
  })) as { external_id: string; name: string }[]
  const names = new Map(locations.map((location) => [location.external_id, location.name]))

  const lastRuns: Partial<Record<IntegrationSyncStream, IntegrationSyncRunDTO | null>> = {}
  for (const stream of STREAMS) {
    lastRuns[stream] = await latestSyncRun(req.scope, sellerId, providerId, stream)
  }

  res.json({
    summary: {
      ...counts,
      from_date: fromDate,
      by_location: counts.by_location.map((row) => ({
        ...row,
        location_name: names.get(row.location_external_id) ?? null,
      })),
      last_runs: lastRuns,
    },
  })
}
