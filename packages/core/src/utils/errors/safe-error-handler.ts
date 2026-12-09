import { errorHandler } from "@medusajs/framework/http"
import type {
  MedusaErrorHandlerFunction,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"

import { internalDetailOf, toSafeError } from "./safe-error"

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/**
 * Medusa's error handler with database details removed from responses.
 * The original error is logged on the server; status codes and response shape
 * stay Medusa's.
 */
export function safeErrorHandler(): MedusaErrorHandlerFunction {
  const medusaHandler = errorHandler()

  return (error: unknown, req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const logger: Pick<Logger, "warn"> = req.scope
      ? req.scope.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      : console

    const detail = internalDetailOf(error)
    if (detail) {
      logger.warn(`${req.method} ${req.path}: ${describe(error)} Detail: ${detail}`)
    }

    const safe = toSafeError(error)
    if (safe !== error) {
      logger.warn(`${req.method} ${req.path}: database error hidden from the client: ${describe(error)}`)
    }

    return medusaHandler(safe, req, res, next)
  }
}
