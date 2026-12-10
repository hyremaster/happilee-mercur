import type { TypesenseCollectionSchema, TypesenseFieldSchema } from "./typesense-client"

export interface SearchCollectionNames {
  /** Normalised prefix (`""` or e.g. `"stage_"`). Every name below starts with it. */
  prefix: string
  productsAlias: string
  /** First products collection; paired with the unversioned branch stock collection. */
  productsInitial: string
  /** Branch stock collection paired with `productsInitial`. */
  legacyBranchStock: string
  suggestionEntities: string
  /** Collections and rules created by earlier builds; removed on bootstrap. */
  legacyAnalyticsCollections: string[]
  legacyAnalyticsRules: string[]
}

export function normalizeCollectionPrefix(rawPrefix?: string): string {
  const clean = (rawPrefix ?? "").trim().replace(/[^a-zA-Z0-9_-]/g, "")
  return clean ? (clean.endsWith("_") ? clean : `${clean}_`) : ""
}

export function buildCollectionNames(rawPrefix?: string): SearchCollectionNames {
  const prefix = normalizeCollectionPrefix(rawPrefix)
  return {
    prefix,
    productsAlias: `${prefix}products`,
    productsInitial: `${prefix}products_v1`,
    legacyBranchStock: `${prefix}product_branch_stock`,
    suggestionEntities: `${prefix}suggestions_entities`,
    legacyAnalyticsCollections: [`${prefix}popular_queries`, `${prefix}nohits_queries`],
    legacyAnalyticsRules: [
      `${prefix}products_popular_queries`,
      `${prefix}products_nohits_queries`,
    ],
  }
}

/** Name of a new products/branch-stock pair for a full re-index. */
export function buildVersionedPair(
  names: SearchCollectionNames,
  version: number
): { products: string; branchStock: string } {
  return {
    products: `${names.productsAlias}_v${version}`,
    branchStock: `${names.prefix}product_branch_stock_v${version}`,
  }
}

/**
 * Branch stock collection paired with a products collection. Each products
 * collection gets its own branch stock collection (the JOIN reference points at
 * a concrete collection), so a re-index can build both before switching.
 */
export function branchStockCollectionFor(
  names: SearchCollectionNames,
  productsCollection: string
): string {
  if (productsCollection === names.productsInitial) {
    return names.legacyBranchStock
  }
  const match = productsCollection.match(/_v(\d+)$/)
  if (match && productsCollection === `${names.productsAlias}_v${match[1]}`) {
    return `${names.prefix}product_branch_stock_v${match[1]}`
  }
  return names.legacyBranchStock
}

/** True for products or branch stock collections this prefix owns (any version). */
export function isOwnVersionedCollection(
  names: SearchCollectionNames,
  collectionName: string
): boolean {
  const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const products = new RegExp(`^${escape(names.productsAlias)}_v\\d+$`)
  const stock = new RegExp(`^${escape(names.prefix)}product_branch_stock(_v\\d+)?$`)
  return products.test(collectionName) || stock.test(collectionName)
}

/**
 * Fields added after the first release. `ensureCollections` PATCHes them onto
 * an existing products collection so queries that name them keep working.
 */
export const PRODUCTS_SCHEMA_ADDED_FIELDS: TypesenseFieldSchema[] = [
  { name: "synonym_terms", type: "string[]", optional: true },
  { name: "indexed_at", type: "int64", optional: true },
]

export function buildProductsSchema(collectionName: string): TypesenseCollectionSchema {
  return {
    name: collectionName,
    enable_nested_fields: false,
    fields: [
      { name: "id", type: "string" },
      { name: "seller_id", type: "string", facet: true },
      { name: "seller_handle", type: "string", facet: true },
      { name: "seller_status", type: "string", facet: true },
      { name: "handle", type: "string", index: false },
      { name: "thumbnail", type: "string", optional: true, index: false },

      { name: "title", type: "string", infix: true, sort: true },
      { name: "subtitle", type: "string", optional: true },
      { name: "description", type: "string", optional: true },
      { name: "aliases", type: "string[]", optional: true, infix: true },

      { name: "brand_id", type: "string", optional: true, facet: true },
      { name: "brand", type: "string", optional: true, facet: true, infix: true },
      { name: "brand_handle", type: "string", optional: true, index: false },

      { name: "form", type: "string", optional: true, facet: true },
      { name: "therapeutic_class", type: "string", optional: true, facet: true },
      { name: "generic_category", type: "string", optional: true, facet: true },
      { name: "composition", type: "string", optional: true, facet: true, infix: true },
      { name: "attributes_kv", type: "string[]", optional: true, facet: true },

      { name: "category_ids", type: "string[]", optional: true, facet: true },
      { name: "category_names", type: "string[]", optional: true, facet: true },
      { name: "collection_id", type: "string", optional: true, facet: true },
      { name: "collection_title", type: "string", optional: true },
      { name: "tags", type: "string[]", optional: true, facet: true },

      { name: "skus", type: "string[]", optional: true, infix: true },
      { name: "barcodes", type: "string[]", optional: true },
      { name: "variant_titles", type: "string[]", optional: true },
      { name: "requires_prescription", type: "bool", facet: true },

      { name: "price_min", type: "float", facet: true, sort: true },
      { name: "price_max", type: "float", facet: true, sort: true },
      { name: "mrp_min", type: "float", optional: true },
      { name: "discount_pct", type: "int32", facet: true, sort: true },
      { name: "has_any_stock", type: "bool", facet: true, sort: true },

      { name: "rating", type: "float", facet: true, sort: true },
      { name: "review_count", type: "int32", sort: true },
      { name: "popularity_score", type: "int32", sort: true },
      { name: "created_at", type: "int64", sort: true },
      ...PRODUCTS_SCHEMA_ADDED_FIELDS,
    ],
    default_sorting_field: "popularity_score",
    token_separators: ["-", "/", "(", ")", "+", "."],
  }
}

export function buildBranchStockSchema(
  branchStockCollectionName: string,
  productsTargetCollection: string
): TypesenseCollectionSchema {
  return {
    name: branchStockCollectionName,
    fields: [
      { name: "id", type: "string" },
      {
        name: "product_id",
        type: "string",
        reference: `${productsTargetCollection}.id`,
      },
      { name: "seller_id", type: "string", facet: true },
      { name: "location_id", type: "string", facet: true },
      { name: "availability_rank", type: "int32", sort: true },
      { name: "stock_state", type: "string", facet: true },
      { name: "updated_at", type: "int64", sort: true },
    ],
  }
}

export function buildSuggestionEntitiesSchema(
  collectionName: string
): TypesenseCollectionSchema {
  return {
    name: collectionName,
    fields: [
      { name: "id", type: "string" },
      { name: "seller_id", type: "string", facet: true },
      { name: "entity_type", type: "string", facet: true },
      { name: "entity_id", type: "string", index: false },
      { name: "name", type: "string", infix: true },
      { name: "handle", type: "string", index: false },
      { name: "product_count", type: "int32", sort: true },
    ],
    default_sorting_field: "product_count",
  }
}

/**
 * Default pharmacy & Indian wellness synonym presets (can be seeded for stores
 * whose industry is `pharmacy`, and edited via Vendor Panel).
 */
export interface SynonymPreset {
  id: string
  root?: string
  synonyms: string[]
}

export const DEFAULT_PHARMACY_SYNONYMS: SynonymPreset[] = [
  { id: "pharma_tab", synonyms: ["tab", "tabs", "tablet", "tablets"] },
  { id: "pharma_cap", synonyms: ["cap", "caps", "capsule", "capsules"] },
  { id: "pharma_syp", synonyms: ["syp", "syrup", "syrups"] },
  { id: "pharma_crm", synonyms: ["crm", "cream", "creams"] },
  { id: "pharma_lot", synonyms: ["lot", "lotion", "lotions"] },
  { id: "pharma_oint", synonyms: ["oint", "ointment"] },
  { id: "pharma_sol", synonyms: ["sol", "solution"] },
  { id: "pharma_sf", synonyms: ["s/f", "sf", "sugar free", "sugarfree"] },
  { id: "pharma_vit", synonyms: ["vit", "vitamin", "vitamins"] },
  { id: "pharma_bp", synonyms: ["bp", "blood pressure"] },
  { id: "pharma_cleanser", synonyms: ["face wash", "facewash", "cleanser"] },
  { id: "pharma_moisturizer", synonyms: ["moisturiser", "moisturizer"] },
  { id: "pharma_sunscreen", synonyms: ["sunscreen", "sunblock", "spf"] },
  { id: "pharma_acne", synonyms: ["acne", "pimples", "pimple"] },
  { id: "pharma_dandruff", synonyms: ["dandruff", "anti dandruff", "antidandruff"] },
  { id: "pharma_diaper", synonyms: ["diaper", "diapers", "nappy", "nappies"] },
]
