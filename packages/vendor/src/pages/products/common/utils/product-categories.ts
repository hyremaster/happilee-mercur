import type { HttpTypes } from "@medusajs/types";

export const PRIMARY_CATEGORY_METADATA_KEY = "primary_category_id";

const uniqueIds = (ids: readonly (string | null | undefined)[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (typeof id === "string" && id.trim().length > 0 && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
};

export interface SplitProductCategoriesResult {
  primaryCategory: HttpTypes.AdminProductCategory | null;
  secondaryCategories: HttpTypes.AdminProductCategory[];
  primaryCategoryIds: string[];
  secondaryCategoryIds: string[];
}

/**
 * Splits a product's native Medusa `categories` into a single primary category
 * (tracked via `metadata.primary_category_id`, falling back to the first
 * category for existing/synced products) and zero or more secondary categories.
 */
export function splitProductCategories(
  categories: readonly HttpTypes.AdminProductCategory[] | null | undefined,
  metadata: Record<string, unknown> | null | undefined,
): SplitProductCategoriesResult {
  const deduped: HttpTypes.AdminProductCategory[] = [];
  const seen = new Set<string>();
  for (const cat of categories ?? []) {
    if (cat?.id && !seen.has(cat.id)) {
      seen.add(cat.id);
      deduped.push(cat);
    }
  }

  if (deduped.length === 0) {
    return {
      primaryCategory: null,
      secondaryCategories: [],
      primaryCategoryIds: [],
      secondaryCategoryIds: [],
    };
  }

  const rawPrimaryId = metadata?.[PRIMARY_CATEGORY_METADATA_KEY];
  const primaryId = typeof rawPrimaryId === "string" ? rawPrimaryId : null;
  const primaryCategory =
    (primaryId ? deduped.find((cat) => cat.id === primaryId) : undefined) ??
    deduped[0];

  const secondaryCategories = deduped.filter(
    (cat) => cat.id !== primaryCategory.id,
  );

  return {
    primaryCategory,
    secondaryCategories,
    primaryCategoryIds: [primaryCategory.id],
    secondaryCategoryIds: secondaryCategories.map((cat) => cat.id),
  };
}

export interface MergedProductCategoryIds {
  primaryCategoryId: string | null;
  secondaryCategoryIds: string[];
  categoryIds: string[];
}

/**
 * Merges Primary Category + Secondary Categories into Medusa's native
 * `product.categories` ID list while recording which ID is primary.
 */
export function mergeProductCategoryIds(
  primaryCategoryIds: readonly (string | null | undefined)[] | null | undefined,
  secondaryCategoryIds: readonly (string | null | undefined)[] | null | undefined,
): MergedProductCategoryIds {
  const normalizedPrimary = uniqueIds(primaryCategoryIds ?? []);
  const primaryCategoryId = normalizedPrimary[0] ?? null;
  const normalizedSecondary = uniqueIds(secondaryCategoryIds ?? []).filter(
    (id) => id !== primaryCategoryId,
  );

  const categoryIds = primaryCategoryId
    ? [primaryCategoryId, ...normalizedSecondary]
    : normalizedSecondary;

  return {
    primaryCategoryId,
    secondaryCategoryIds: normalizedSecondary,
    categoryIds,
  };
}
