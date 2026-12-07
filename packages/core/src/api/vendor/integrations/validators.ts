import { IntegrationSyncStream } from "@mercurjs/types"
import { z } from "zod"

const integrationValues = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()])
)

export type VendorSaveIntegrationType = z.infer<typeof VendorSaveIntegration>
export const VendorSaveIntegration = z
  .object({
    label: z.string().max(100).nullish(),
    is_enabled: z.boolean().optional(),
    credentials: integrationValues.optional(),
    settings: integrationValues.optional(),
    test: z.boolean().optional(),
  })
  .strict()

export type VendorTestIntegrationType = z.infer<typeof VendorTestIntegration>
export const VendorTestIntegration = z
  .object({
    credentials: integrationValues.optional(),
    settings: integrationValues.optional(),
  })
  .strict()

export type VendorUpdateIntegrationLocationType = z.infer<
  typeof VendorUpdateIntegrationLocation
>
export const VendorUpdateIntegrationLocation = z
  .object({
    stock_location_id: z.string().min(1).nullable(),
  })
  .strict()

export type VendorListIntegrationSyncRunsType = z.infer<
  typeof VendorListIntegrationSyncRuns
>
export const VendorListIntegrationSyncRuns = z.object({
  stream: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
})

export type VendorSetIntegrationCategoryRuleType = z.infer<
  typeof VendorSetIntegrationCategoryRule
>
export const VendorSetIntegrationCategoryRule = z
  .object({
    source_field: z.string().min(1),
    source_value: z.string().min(1),
    category_id: z.string().min(1),
  })
  .strict()

export type VendorListIntegrationCategoryRuleValuesType = z.infer<
  typeof VendorListIntegrationCategoryRuleValues
>
export const VendorListIntegrationCategoryRuleValues = z.object({
  field: z.string().min(1).optional(),
})

export type VendorRunIntegrationSyncType = z.infer<typeof VendorRunIntegrationSync>
export type VendorIntegrationSalesSummaryType = z.infer<typeof VendorIntegrationSalesSummary>
export const VendorIntegrationSalesSummary = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
})

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD.")

export const VendorRunIntegrationSync = z
  .object({
    stream: z.nativeEnum(IntegrationSyncStream),
    /** Sales backfill only: bill-date range, India time. */
    from_date: IsoDate.optional(),
    to_date: IsoDate.optional(),
  })
  .strict()
  .refine(
    (body) =>
      body.stream === IntegrationSyncStream.SALES_BACKFILL ||
      (body.from_date === undefined && body.to_date === undefined),
    { message: "Dates can only be given for a sales backfill.", path: ["from_date"] }
  )
