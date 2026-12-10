import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MercurModules } from "@mercurjs/types"

import type { SearchModuleService } from "../../../../modules/search"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const search = req.scope.resolve<SearchModuleService>(MercurModules.SEARCH)
  const health = await search.getHealth()
  res.json(health)
}
