import { createHash, randomBytes, timingSafeEqual } from "crypto"

/**
 * Device session settings, from env:
 * - MOBILE_ACCESS_TOKEN_TTL_SECONDS (default 900 = 15 min)
 * - MOBILE_REFRESH_TOKEN_TTL_DAYS (default 60, slides on every refresh)
 * - MOBILE_SESSION_MAX_DAYS (default 180, hard limit from sign-in)
 * - MOBILE_LOGIN_MAX_AGE_SECONDS (default 600: a sign-in token older than
 *   this can't start a device session)
 */
const numberFromEnv = (name: string, fallback: number) => {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? value : fallback
}

export const memberSessionConfig = () => ({
  accessTokenTtlSeconds: numberFromEnv("MOBILE_ACCESS_TOKEN_TTL_SECONDS", 900),
  refreshTokenTtlDays: numberFromEnv("MOBILE_REFRESH_TOKEN_TTL_DAYS", 60),
  maxSessionDays: numberFromEnv("MOBILE_SESSION_MAX_DAYS", 180),
  loginMaxAgeSeconds: numberFromEnv("MOBILE_LOGIN_MAX_AGE_SECONDS", 600),
})

const DAY_MS = 86_400_000

export const addDays = (from: Date, days: number) => new Date(from.getTime() + days * DAY_MS)

/** `<session id>.<random secret>`: the id finds the row, the hash proves the secret. */
export const generateRefreshToken = (sessionId: string) =>
  `${sessionId}.${randomBytes(32).toString("base64url")}`

export const parseRefreshToken = (token: string): { sessionId: string } | null => {
  const dot = token.indexOf(".")
  if (dot <= 0 || dot === token.length - 1) {
    return null
  }
  const sessionId = token.slice(0, dot)
  return /^mdsess_[A-Za-z0-9]+$/.test(sessionId) ? { sessionId } : null
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

export const sameHash = (a: string | null | undefined, b: string) => {
  if (!a || a.length !== b.length) {
    return false
  }
  return timingSafeEqual(Buffer.from(a), Buffer.from(b))
}
