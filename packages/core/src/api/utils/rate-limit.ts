import { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework"

type Window = { count: number; resetAt: number }

/**
 * Fixed-window rate limit kept in this process's memory (one API process per
 * environment today). Answers 429 with Retry-After once `limit` requests share
 * a key within `windowMs`.
 */
export const rateLimit = (options: {
  name: string
  limit: number
  windowMs: number
  key: (req: MedusaRequest) => string | null
}) => {
  const windows = new Map<string, Window>()
  let lastSweep = Date.now()

  return (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const now = Date.now()
    if (now - lastSweep > options.windowMs) {
      for (const [key, window] of windows) {
        if (window.resetAt <= now) {
          windows.delete(key)
        }
      }
      lastSweep = now
    }

    const key = options.key(req)
    if (!key) {
      return next()
    }
    const id = `${options.name}:${key}`
    const current = windows.get(id)
    const window = current && current.resetAt > now ? current : { count: 0, resetAt: now + options.windowMs }
    window.count += 1
    windows.set(id, window)

    if (window.count > options.limit) {
      res.setHeader("Retry-After", String(Math.ceil((window.resetAt - now) / 1000)))
      return res.status(429).json({
        type: "too_many_requests",
        message: "Too many attempts. Wait a little and try again.",
      })
    }
    return next()
  }
}

export const clientIp = (req: MedusaRequest) => req.ip || req.socket?.remoteAddress || "unknown"
