import { z } from "zod"

/**
 * A shopper picked a product found by search. `session_id` is an anonymous
 * random id the browser keeps; it is hashed before it is stored.
 */
export const StoreRecordSearchPick = z
  .object({
    query: z.string().trim().min(2).max(120),
    product_id: z.string().trim().min(1).max(64),
    session_id: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{16,64}$/, "session_id must be 16-64 letters, digits, - or _"),
    action: z.enum(["click", "add_to_cart"]).optional().default("click"),
  })
  .strict()

export type StoreRecordSearchPickType = z.infer<typeof StoreRecordSearchPick>
