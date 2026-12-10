import { validateAndTransformBody } from "@medusajs/framework"
import { PolicyOperation } from "@medusajs/framework/utils"
import { MiddlewareRoute } from "@medusajs/medusa"

import {
  VendorImportRefillItems,
  VendorUpdateRefillItem,
  VendorUpdateRefillReminderConfig,
} from "./validators"

const resource = "refill_reminder"

// Settings → Refill reminders. The global /vendor/* middlewares resolve the
// active store; these policies limit access to roles granted `refill_reminder`.
export const vendorRefillRemindersMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/vendor/refill-reminders/config",
    middlewares: [],
    policies: [{ resource, operation: PolicyOperation.read }],
  },
  {
    method: ["POST"],
    matcher: "/vendor/refill-reminders/config",
    middlewares: [validateAndTransformBody(VendorUpdateRefillReminderConfig)],
    policies: [{ resource, operation: PolicyOperation.update }],
  },
  {
    method: ["GET"],
    matcher: "/vendor/refill-reminders/overview",
    middlewares: [],
    policies: [{ resource, operation: PolicyOperation.read }],
  },
  {
    method: ["GET"],
    matcher: "/vendor/refill-reminders/dispatches",
    middlewares: [],
    policies: [{ resource, operation: PolicyOperation.read }],
  },
  {
    method: ["POST"],
    matcher: "/vendor/refill-reminders/dispatches/:id/cancel",
    middlewares: [],
    policies: [{ resource, operation: PolicyOperation.update }],
  },
  {
    method: ["POST"],
    matcher: "/vendor/refill-reminders/dispatches/:id/approve",
    middlewares: [],
    policies: [{ resource, operation: PolicyOperation.update }],
  },
  {
    method: ["POST"],
    matcher: "/vendor/refill-reminders/dispatches/:id/restore",
    middlewares: [],
    policies: [{ resource, operation: PolicyOperation.update }],
  },
  {
    method: ["POST"],
    matcher: "/vendor/refill-reminders/compute",
    middlewares: [],
    policies: [{ resource, operation: PolicyOperation.update }],
  },
  {
    method: ["GET"],
    matcher: "/vendor/refill-reminders/items",
    middlewares: [],
    policies: [{ resource, operation: PolicyOperation.read }],
  },
  {
    method: ["POST"],
    matcher: "/vendor/refill-reminders/items/import",
    middlewares: [validateAndTransformBody(VendorImportRefillItems)],
    policies: [{ resource, operation: PolicyOperation.update }],
  },
  {
    method: ["POST"],
    matcher: "/vendor/refill-reminders/items/:id",
    middlewares: [validateAndTransformBody(VendorUpdateRefillItem)],
    policies: [{ resource, operation: PolicyOperation.update }],
  },
  {
    method: ["DELETE"],
    matcher: "/vendor/refill-reminders/items/:id",
    middlewares: [],
    policies: [{ resource, operation: PolicyOperation.delete }],
  },
]
