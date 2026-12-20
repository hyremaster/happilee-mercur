/**
 * Public settings the vendor mobile app reads before signing in. All from env,
 * so each environment can differ without a release.
 */

export type SignInMethod = {
  id: string
  type: "password" | "otp" | "oauth" | "sso"
  label: string
  /** The call that returns a sign-in token, which the app then exchanges at POST /vendor/mobile/sessions. */
  sign_in: { method: "POST"; path: string; fields: string[] }
}

/**
 * Every sign-in method the API knows. VENDOR_AUTH_METHODS (comma list of ids)
 * picks which the app shows; default: emailpass. New methods are added here
 * once their Medusa auth provider exists for the `member` actor.
 */
const KNOWN_METHODS: Record<string, SignInMethod> = {
  emailpass: {
    id: "emailpass",
    type: "password",
    label: "Email and password",
    sign_in: { method: "POST", path: "/auth/member/emailpass", fields: ["email", "password"] },
  },
}

export const enabledSignInMethods = (): SignInMethod[] => {
  const wanted = (process.env.VENDOR_AUTH_METHODS ?? "emailpass")
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean)
  const methods = wanted
    .map((id) => KNOWN_METHODS[id])
    .filter((method): method is SignInMethod => !!method)
  return methods.length ? methods : [KNOWN_METHODS.emailpass]
}

/** MEMBER_PASSWORD_RESET_ENABLED=true once reset emails can be delivered. */
export const passwordResetAvailable = () =>
  (process.env.MEMBER_PASSWORD_RESET_ENABLED ?? "").trim().toLowerCase() === "true"

/** How the app runs a reset; shown whether or not it's switched on yet. */
export const passwordResetFlow = () => ({
  available: passwordResetAvailable(),
  request: {
    method: "POST" as const,
    path: "/auth/member/emailpass/reset-password",
    fields: ["identifier"],
    metadata: { client: "mobile" },
  },
  update: {
    method: "POST" as const,
    path: "/auth/member/emailpass/update",
    fields: ["password"],
    auth: "Bearer <token from the reset link>",
  },
  link_minutes: 15,
})

export type Platform = "ios" | "android"

/** Compare dotted versions ("1.10.2" > "1.9"); non-numeric parts count as 0. */
export const compareVersions = (a: string, b: string): number => {
  const parts = (v: string) => v.split(/[.+-]/).slice(0, 3).map((p) => Number.parseInt(p, 10) || 0)
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0)
    if (diff !== 0) {
      return diff > 0 ? 1 : -1
    }
  }
  return 0
}

const VERSION = /^\d+(\.\d+){0,2}$/
const versionFromEnv = (name: string) => {
  const value = (process.env[name] ?? "").trim()
  return VERSION.test(value) ? value : null
}

/** none: up to date; recommended: older than latest; required: older than minimum. */
export const updateNeeded = (
  platform: Platform,
  appVersion: string
): "none" | "recommended" | "required" => {
  const minimum = versionFromEnv(`MOBILE_MIN_VERSION_${platform.toUpperCase()}`)
  const latest = versionFromEnv(`MOBILE_LATEST_VERSION_${platform.toUpperCase()}`)
  if (minimum && compareVersions(appVersion, minimum) < 0) {
    return "required"
  }
  if (latest && compareVersions(appVersion, latest) < 0) {
    return "recommended"
  }
  return "none"
}

/**
 * MOBILE_FEATURES: switches for the app, as a JSON object ({"products": true})
 * or a comma list ("products,!stock_edit": "!" turns one off).
 */
export const mobileFeatures = (): Record<string, boolean> => {
  const raw = (process.env.MOBILE_FEATURES ?? "").trim()
  if (!raw) {
    return {}
  }
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      return Object.fromEntries(
        Object.entries(parsed).filter(([, v]) => typeof v === "boolean") as [string, boolean][]
      )
    } catch {
      return {}
    }
  }
  return Object.fromEntries(
    raw
      .split(",")
      .map((item) => item.trim())
      .filter((item) => /^!?[a-z0-9_]+$/i.test(item))
      .map((item) => (item.startsWith("!") ? [item.slice(1), false] : [item, true]))
  )
}

export const mobileConfig = () => ({
  api_version: 1,
  versions: {
    ios: {
      minimum: versionFromEnv("MOBILE_MIN_VERSION_IOS"),
      latest: versionFromEnv("MOBILE_LATEST_VERSION_IOS"),
      store_url: process.env.MOBILE_STORE_URL_IOS?.trim() || null,
    },
    android: {
      minimum: versionFromEnv("MOBILE_MIN_VERSION_ANDROID"),
      latest: versionFromEnv("MOBILE_LATEST_VERSION_ANDROID"),
      store_url: process.env.MOBILE_STORE_URL_ANDROID?.trim() || null,
    },
  },
  support: {
    email: process.env.MOBILE_SUPPORT_EMAIL?.trim() || null,
    phone: process.env.MOBILE_SUPPORT_PHONE?.trim() || null,
  },
  features: mobileFeatures(),
})
