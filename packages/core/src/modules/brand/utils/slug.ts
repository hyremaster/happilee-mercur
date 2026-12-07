import { MedusaError } from "@medusajs/framework/utils"

const HANDLE_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function slugifyHandle(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export function normalizeAndValidateBrandHandle(
  handle: string | undefined,
  fallbackName: string
): string {
  const candidate =
    handle !== undefined && handle.trim().length > 0
      ? handle.trim().toLowerCase()
      : slugifyHandle(fallbackName)

  if (!candidate || !HANDLE_REGEX.test(candidate)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Brand handle must contain lowercase letters, numbers, and hyphens only."
    )
  }
  return candidate
}
