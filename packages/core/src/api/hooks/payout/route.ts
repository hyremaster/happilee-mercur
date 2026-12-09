import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const event = {
      data: req.body, rawData: req.rawBody, headers: req.headers
    }

    const eventBus = req.scope.resolve(Modules.EVENT_BUS)

    await eventBus.emit(
      {
        name: "payout.webhook_received",
        data: event,
      },
      {
        delay: 5000,
        attempts: 3,
      }
    )
  } catch (err: unknown) {
    // Public endpoint: the queue/infrastructure error stays in the server log.
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`Payout webhook could not be queued: ${err instanceof Error ? err.message : String(err)}`)
    res.status(400).send("Webhook Error")
    return
  }

  res.sendStatus(200)
}
