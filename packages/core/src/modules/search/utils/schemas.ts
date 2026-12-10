import type { TypesenseCollectionSchema, TypesenseSynonymSetItem } from "./typesense-client"

export interface SearchCollectionNames {
  productsAlias: string
  productsInitial: string
  branchStock: string
  suggestionEntities: string
  popularQueries: string
  nohitsQueries: string
  popularRuleName: string
  nohitsRuleName: string
}

export function buildCollectionNames(rawPrefix?: string): SearchCollectionNames {
  const clean = (rawPrefix ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
  const prefix = clean ? (clean.endsWith("_") ? clean : `${clean}_`) : ""

  return {
    productsAlias: `${prefix}products`,
    productsInitial: `${prefix}products_v1`,
    branchStock: `${prefix}product_branch_stock`,
    suggestionEntities: `${prefix}suggestions_entities`,
    popularQueries: `${prefix}popular_queries`,
    nohitsQueries: `${prefix}nohits_queries`,
    popularRuleName: `${prefix}products_popular_queries`,
    nohitsRuleName: `${prefix}products_nohits_queries`,
  }
}

export function sellerSynonymSetName(
  sellerId: string,
  rawPrefix?: string
): string {
  const clean = (rawPrefix ?? "").trim().replace(/[^a-zA-Z0-9_-]/g, "")
  const prefix = clean ? (clean.endsWith("_") ? clean : `${clean}_`) : ""
  return `${prefix}syn_${sellerId}`
}

export function sellerCurationSetName(
  sellerId: string,
  rawPrefix?: string
): string {
  const clean = (rawPrefix ?? "").trim().replace(/[^a-zA-Z0-9_-]/g, "")
  const prefix = clean ? (clean.endsWith("_") ? clean : `${clean}_`) : ""
  return `${prefix}cur_${sellerId}`
}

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

export function buildAnalyticsQuerySchema(
  collectionName: string
): TypesenseCollectionSchema {
  return {
    name: collectionName,
    fields: [
      { name: "q", type: "string" },
      { name: "count", type: "int32", sort: true },
      { name: "analytics_tag", type: "string", optional: true, facet: true },
    ],
  }
}

/**
 * Default pharmacy & Indian wellness synonym presets (can be seeded for stores
 * whose industry is `pharmacy`, and edited via Vendor Panel).
 */
export const DEFAULT_PHARMACY_SYNONYMS: TypesenseSynonymSetItem[] = [
  { id: "pharma_tab", synonyms: ["tab", "tabs", "tablet", "tablets"] },
  { id: "pharma_cap", synonyms: ["cap", "caps", "capsule", "capsules"] },
  { id: "pharma_syp", synonyms: ["syp", "syrup", "syrups"] },
  { id: "pharma_crm", synonyms: ["crm", "cream", "creams"] },
  { id: "pharma_lot", synonyms: ["lot", "lotion", "lotions"] },
  { id: "pharma_oint", synonyms: ["oint", "ointment", "gel"] },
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
