import { MedusaService } from "@medusajs/framework/utils"

import VariantAvailability from "./models/variant-availability"
import VariantLocationAvailability from "./models/variant-location-availability"

class VariantAvailabilityModuleService extends MedusaService({
  VariantAvailability,
  VariantLocationAvailability,
}) {}

export default VariantAvailabilityModuleService
