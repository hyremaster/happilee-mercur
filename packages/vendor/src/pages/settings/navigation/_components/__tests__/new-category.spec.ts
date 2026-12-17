import { describe, expect, test } from "bun:test";

import { newCategoryBody } from "../new-category";

const existing = [{ name: "Beauty" }, { name: "Personal & Baby" }];

describe("newCategoryBody", () => {
  test("makes an active, public, top-level category from the trimmed name", () => {
    expect(newCategoryBody("  Ayurveda  ", existing)).toEqual({
      body: { name: "Ayurveda", is_active: true, is_internal: false, parent_category_id: null },
    });
  });

  test("refuses an empty name", () => {
    expect(newCategoryBody("   ", existing)).toEqual({ error: "required" });
  });

  test("refuses a name the navigation already has, ignoring case and spaces", () => {
    expect(newCategoryBody(" beauty ", existing)).toEqual({ error: "duplicate" });
    expect(newCategoryBody("PERSONAL & BABY", existing)).toEqual({ error: "duplicate" });
  });

  test("refuses a name longer than 60 characters", () => {
    expect(newCategoryBody("x".repeat(61), existing)).toEqual({ error: "tooLong" });
    expect(newCategoryBody("x".repeat(60), existing)).toHaveProperty("body");
  });
});
