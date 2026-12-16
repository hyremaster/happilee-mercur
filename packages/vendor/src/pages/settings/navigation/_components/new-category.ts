/** Longest name the navbar shows well. */
export const MAX_CATEGORY_NAME = 60;

export type NewCategoryError = "required" | "duplicate" | "tooLong";

export type NewCategoryBody = {
  name: string;
  is_active: true;
  is_internal: false;
  parent_category_id: null;
};

const normalise = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The category to create from the Navigation page: top level, active and
 * public, so the navigation lists it straight away (it only lists those).
 */
export function newCategoryBody(
  rawName: string,
  existing: { name: string }[]
): { body: NewCategoryBody } | { error: NewCategoryError } {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (!name) {
    return { error: "required" };
  }
  if (name.length > MAX_CATEGORY_NAME) {
    return { error: "tooLong" };
  }
  if (existing.some((c) => normalise(c.name) === normalise(name))) {
    return { error: "duplicate" };
  }
  return { body: { name, is_active: true, is_internal: false, parent_category_id: null } };
}
