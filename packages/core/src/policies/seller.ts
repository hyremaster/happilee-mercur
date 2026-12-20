import {
  definePolicies,
  PolicyDefinition,
  toPascalCase,
} from "@medusajs/framework/utils"
import {
  VENDOR_PERMISSION_AREAS,
  vendorAreaOperations,
} from "@mercurjs/types"

// One RBAC policy per vendor permission in the catalogue, synced to the
// database at startup so roles can be bound to them.
const policies: PolicyDefinition[] = VENDOR_PERMISSION_AREAS.flatMap((area) =>
  vendorAreaOperations(area).map((operation) => ({
    name: toPascalCase(operation) + toPascalCase(area.resource),
    resource: area.resource,
    operation,
    description: `${area.label}: ${operation.replace(/_/g, " ")}`,
  }))
)

export const sellerPolicies = definePolicies(policies)
