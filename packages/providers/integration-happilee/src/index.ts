import { ModuleProvider } from "@medusajs/framework/utils"

import { HappileeIntegrationProvider } from "./services/happilee-provider"

export { HappileeIntegrationProvider }
export type { HappileeProviderOptions } from "./services/happilee-provider"

// Registered under the store integrations module (`@mercurjs/core/modules/integration`).
export default ModuleProvider("integration", {
  services: [HappileeIntegrationProvider],
})
