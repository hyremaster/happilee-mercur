import { MedusaRequest, MedusaResponse } from "@medusajs/framework"
import { MedusaError } from "@medusajs/framework/utils"

import { mobileConfig, Platform, updateNeeded } from "../_lib/app-config"

/**
 * GET /vendor/mobile/config?platform=android&app_version=1.2.0 (public)
 *
 * Settings for the vendor mobile app: minimum and latest version per
 * platform, support contact and feature switches. With `platform` and
 * `app_version` it also answers `update`: none | recommended | required.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const platform = typeof req.query.platform === "string" ? req.query.platform : undefined
  const appVersion = typeof req.query.app_version === "string" ? req.query.app_version : undefined

  if (platform !== undefined && platform !== "ios" && platform !== "android") {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "platform must be ios or android.")
  }
  if (appVersion !== undefined && !/^\d+(\.\d+){0,2}$/.test(appVersion)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "app_version must look like 1.2.3.")
  }

  res.setHeader("Cache-Control", "public, max-age=300")
  res.json({
    ...mobileConfig(),
    update: platform && appVersion ? updateNeeded(platform as Platform, appVersion) : null,
  })
}
