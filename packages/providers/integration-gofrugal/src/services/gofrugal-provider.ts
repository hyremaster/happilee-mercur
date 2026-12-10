import { MedusaError } from "@medusajs/framework/utils"
import type {
  ExternalAttributes,
  ExternalItem,
  ExternalItemPrice,
  ExternalLocation,
  ExternalSale,
  ExternalSaleKind,
  ExternalSaleLine,
  ExternalStockLevel,
  IIntegrationProvider,
  IntegrationCategory,
  IntegrationConnectionInput,
  IntegrationEligibilityRule,
  IntegrationItemDoseForm,
  IntegrationPage,
  IntegrationPageRequest,
  IntegrationProviderDefinition,
  IntegrationSalesRequest,
  IntegrationTestResult,
  ProductSaleRuleValues,
} from "@mercurjs/types"

import { GoFrugalApiError, GoFrugalClient } from "../client/gofrugal-client"

export type GoFrugalProviderOptions = {
  /** Connection-test timeout in ms (default 20000). */
  timeout_ms?: number
  /** Timeout per catalogue page in ms (default 90000; 1000-row item pages are large). */
  sync_timeout_ms?: number
  /** Rows per catalogue page (default 1000, GoFrugal's recommended maximum). */
  page_size?: number
  /** Bills per sales page (default 500; bills carry their lines, so pages are heavy). */
  sales_page_size?: number
}

type GoFrugalEdition = "hq" | "rpos" | "de"

type GoFrugalOutlet = {
  id: number
  name?: string
  shortName?: string
  location?: string
  address?: string
  status?: string
  erpCode?: string | null
}

type GoFrugalPage = {
  eCommerceStores?: GoFrugalOutlet[]
  total_pages?: number
}

type Scalar = string | number | boolean | null

/** One outlet row inside an item (`items[].stock[]`). */
type GoFrugalItemStock = Record<string, Scalar> & {
  outletId?: number | string
  itemReferenceCode?: string | number
  itemTimeStamp?: number | string
}

type GoFrugalItem = Record<string, Scalar | GoFrugalItemStock[] | undefined> & {
  itemId?: number | string
  itemName?: string
  stock?: GoFrugalItemStock[]
}

type GoFrugalPrice = Record<string, Scalar> & {
  itemReferenceCode?: string | number
  outletId?: number | string
  timestamp?: number | string
}

type GoFrugalBatchStock = Record<string, Scalar> & {
  itemId?: number | string
  outletId?: number | string
  stock?: number | string
  mrp?: number | string
}

/** One line of a bill (`salesHeader[].billDetails[]`). */
type GoFrugalBillLine = Record<string, Scalar> & {
  billSerial?: number | string
  itemCode?: number | string
  itemName?: string
  quantity?: number | string
  sellingRate?: number | string
  mrp?: number | string
  itemAmount?: number | string
}

/** A walk-in bill (`salesHeader[]`). Customer fields are personal data. */
type GoFrugalBill = Record<string, Scalar | GoFrugalBillLine[] | undefined> & {
  billNo?: number | string
  billDate?: string
  outletId?: number | string
  referenceNumber?: string
  prefix?: string
  status?: string
  salesType?: string
  salesOrderNo?: number | string
  customerCode?: number | string
  customerName?: string
  customerMobileNo?: string
  amount?: number | string
  totalDiscountAmount?: number | string
  timestamp?: string
  billDetails?: GoFrugalBillLine[]
}

type GoFrugalListPage = {
  items?: GoFrugalItem[]
  price?: GoFrugalPrice[]
  itemStockByBatchPrice?: GoFrugalBatchStock[]
  salesHeader?: GoFrugalBill[]
  total_pages?: number | string
}

/** Placeholders some GoFrugal catalogues use instead of a real value. */
const EMPTY_ATTRIBUTE_VALUE = /^(na|n\/a|none|gift|gift shop|g|\d+)$/i

/** Item-level GoFrugal fields kept as attributes (profiling, eligibility rules later). */
const ITEM_ATTRIBUTE_FIELDS = [
  "itemProductType",
  "itemTaxType",
  "itemProductTaxType",
  "appliesOnline",
  "isReturnable",
  "isCancellable",
  "returnPeriod",
  "fulfilmentMode",
  "decimalsAllowed",
  "foodType",
]

/** Category fields live on each outlet row; the first non-empty value is used. */
const CATEGORY_FIELDS = ["Cat1", "Cat2", "Cat3", "Cat4", "Cat5", "Cat6", "Cat7", "Cat8", "Cat9", "Cat10"]

/** Outlet-row fields kept per location (prices come from the prices stream, D-010). */
const ITEM_LOCATION_ATTRIBUTE_FIELDS = [
  "packing",
  "minSaleQuantity",
  "variantName",
  "parentItemCode",
  "rack",
  "shelf",
  "box",
  "shelfLife",
]

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") {
    return null
  }
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

const toText = (value: unknown): string | null => {
  if (value === null || value === undefined) {
    return null
  }
  const s = String(value).trim()
  return s ? s : null
}

/** GoFrugal flags arrive as booleans, "Y"/"N" or "true"/"false". */
const toFlag = (value: unknown): boolean | null => {
  if (typeof value === "boolean") {
    return value
  }
  const s = toText(value)?.toLowerCase()
  if (s === "y" || s === "yes" || s === "true" || s === "1") {
    return true
  }
  if (s === "n" || s === "no" || s === "false" || s === "0") {
    return false
  }
  return null
}

const pick = (source: Record<string, unknown>, fields: string[]): ExternalAttributes => {
  const out: ExternalAttributes = {}
  for (const field of fields) {
    const value = source[field]
    if (value !== undefined && value !== null && value !== "") {
      out[field] = typeof value === "object" ? JSON.stringify(value) : (value as Scalar)
    }
  }
  return out
}

/** MRP as a stable lot key: "33.6" and "33.60" are the same lot. */
const lotKey = (mrp: unknown): string => {
  const n = toNumber(mrp)
  return n === null ? "unknown" : n.toFixed(2)
}

const maxOf = (current: string | null, value: unknown): string | null => {
  const n = toText(value)
  if (!n || !/^\d+$/.test(n)) {
    return current
  }
  return current === null || BigInt(n) > BigInt(current) ? n : current
}

const MAX_OUTLET_PAGES = 20

const EMPTY_RESPONSE_MESSAGE =
  "GoFrugal returned an empty response. This API may not be enabled for your edition; check the selected edition."

const POS_ERP = "pos_erp" as IntegrationCategory
/** Type-only import of the enum keeps @mercurjs/types out of the runtime bundle. */
const SALE_KIND = "sale" as ExternalSaleKind

const asString = (value: unknown): string =>
  typeof value === "string" ? value.trim() : ""

/**
 * GoFrugal POS/ERP (HQ, RPOS 6/7, Distribution Edition) via the GoFrugal
 * eCommerce API. Auth is the `X-Auth-Token` header.
 *
 * Capabilities: locations (outlets), catalog (items), prices, stock (by MRP
 * batch). This provider only performs **read-only GET calls**. GoFrugal is the
 * merchant's production ERP; write calls (sales orders, customers) belong to
 * the order-sync work and must be explicitly opted into there.
 */
/**
 * Insulin units in one pen, cartridge or vial, from an item name such as
 * "LANTUS 100IU/ML (3ML) CARTRIDGE", "HUMAN MIXTARD 40IU INJ" (a 10 mL vial)
 * or "FIASP PENFILL 3ML" (100 units/mL). Null when unclear.
 */
function insulinUnits(title: string): number | null {
  if (/\d+\s*MG\b|\d\s*X\s*\d/.test(title)) {
    return null
  }
  if (/TOUJEO/.test(title)) {
    return /SOLOSTAR/.test(title) ? 450 : /CART|CATRIDGE/.test(title) ? 900 : null
  }
  const strength = Number(title.match(/(\d+)\s*IU/)?.[1] ?? 0) || null
  const volume = Number(title.match(/(\d+(?:\.\d+)?)\s*ML\b/)?.[1] ?? 0) || null
  const pen = /PEN|CART|CATRIDGE|SOLOSTAR|FLEX\s*TOUCH|REFILL?\b/.test(title)
  if (pen) {
    return (strength ?? 100) * (volume ?? 3)
  }
  if (strength && volume) {
    return strength * volume
  }
  if (strength || /VIAL/.test(title)) {
    // A vial is 10 mL; without a strength it is too unclear.
    return strength ? strength * (volume ?? 10) : null
  }
  return null
}

export class GoFrugalIntegrationProvider implements IIntegrationProvider {
  static identifier = "gofrugal"

  protected readonly options_: Required<GoFrugalProviderOptions>

  constructor(
    _container: Record<string, unknown>,
    options: GoFrugalProviderOptions = {}
  ) {
    this.options_ = {
      timeout_ms: options.timeout_ms ?? 20000,
      sync_timeout_ms: options.sync_timeout_ms ?? 90000,
      page_size: options.page_size ?? 1000,
      sales_page_size: options.sales_page_size ?? 500,
    }
  }

  getDefinition(): IntegrationProviderDefinition {
    return {
      title: "GoFrugal",
      description:
        "Connect your GoFrugal POS / ERP to sync products, stock and prices, and to send online orders to your stores.",
      category: POS_ERP,
      docs_url: "https://help.connect.gofrugal.com/eCommerceAPI/",
      credential_fields: [
        {
          key: "base_url",
          label: "API base URL",
          type: "url",
          required: true,
          placeholder: "https://yourcompany.gofrugal.com/RayMedi_HQ",
          help_text:
            "Your GoFrugal domain plus the product path: /RayMedi_HQ for HQ, /WebReporter for RPOS or Distribution Edition.",
        },
        {
          key: "api_key",
          label: "API key (X-Auth-Token)",
          type: "secret",
          required: true,
          help_text:
            "HQ: Admin → Employee Details → employee with the Ecommerce role → Generate API Key. RPOS: WebReporter → API users.",
        },
      ],
      setting_fields: [
        {
          key: "edition",
          label: "GoFrugal edition",
          type: "select",
          required: true,
          default_value: "hq",
          options: [
            { value: "hq", label: "HQ (head office, multiple outlets)" },
            { value: "rpos", label: "RPOS 6 / RPOS 7 (single store)" },
            { value: "de", label: "Distribution Edition" },
          ],
        },
        {
          key: "company_data_context",
          label: "Company name (Distribution Edition only)",
          type: "text",
          required: false,
          help_text: "Sent as companyDataContext on every Distribution Edition call.",
        },
        {
          key: "default_buffer",
          label: "Default stock buffer",
          type: "number",
          required: false,
          help_text:
            "Units kept back from online sale at each outlet. GoFrugal's own buffer for an item applies when it's larger.",
        },
      ],
    }
  }

  getProductAttributes({
    manufacturer,
    attributes,
  }: {
    manufacturer?: string | null
    attributes?: Record<string, unknown> | null
  }) {
    const read = (value: unknown) => {
      const text = typeof value === "string" ? value.trim() : ""
      return text && !EMPTY_ATTRIBUTE_VALUE.test(text) ? text : null
    }
    const fields: [string, string | null][] = [
      ["Brand", read(manufacturer)],
      ["Form", read(attributes?.Cat1)],
      ["Therapeutic class", read(attributes?.Cat2)],
      ["Generic category", read(attributes?.Cat6)],
      ["Composition", read(attributes?.Cat7)],
    ]
    return fields
      .filter((field): field is [string, string] => field[1] !== null)
      .map(([name, value]) => ({ name, value }))
  }

  /**
   * Return terms from the items feed. Quantity limits aren't mapped: the
   * feed's `minSaleQuantity` is typically 0 or 1 (no real minimum), and the
   * maximum is only in the itemMaster endpoint, which isn't reliably available
   * on HQ.
   */
  getSaleRules({ attributes }: { attributes?: Record<string, unknown> | null }) {
    const rules: ProductSaleRuleValues = {}
    const isReturnable = toFlag(attributes?.isReturnable)
    if (isReturnable !== null) {
      rules.is_returnable = isReturnable
    }
    const returnDays = toNumber(attributes?.returnPeriod)
    if (returnDays !== null && Number.isInteger(returnDays) && returnDays >= 0) {
      rules.return_days = returnDays
    }
    const isCancellable = toFlag(attributes?.isCancellable)
    if (isCancellable !== null) {
      rules.is_cancellable = isCancellable
    }
    return rules
  }

  /**
   * Controlled medicines from GoFrugal's category codes: Cat6 NARCOTIC or
   * PSYCHIATRIC, or a Cat4 schedule of H1 or Notifiable.
   */
  getControlledClass({ attributes }: { attributes?: Record<string, unknown> | null }) {
    const text = (value: unknown) => (typeof value === "string" ? value.trim().toUpperCase() : "")
    const generic = text(attributes?.Cat6)
    if (generic === "NARCOTIC" || generic === "PSYCHIATRIC") {
      return "narcotic_psychiatric" as const
    }
    const schedule = text(attributes?.Cat4)
    if (/\bH1\b|NOTIFIABLE/.test(schedule)) {
      return "scheduled" as const
    }
    return null
  }

  /**
   * How an item is dosed, for refill estimates:
   * - dry-powder inhaler capsules ("ROTACAPS", "REVOCAPS"): a pack of 30
   *   unless the name gives another count ("30S");
   * - insulin (Cat5 Injections or AMPS, Cat1 injection): units per pen,
   *   cartridge or vial from the name. GLP-1 pens (dosed in mg, weekly) and
   *   multi-packs ("5X3ML") are left out, as is anything without a clear size;
   * - loose tablets or capsules: Cat5 "Capsule/Tablets", "TABS", "CAPS"
   *   (Cat1 when Cat5 is empty).
   */
  getDoseForm({
    name,
    attributes,
  }: {
    name?: string | null
    attributes?: Record<string, unknown> | null
  }): IntegrationItemDoseForm | null {
    const text = (value: unknown) => (typeof value === "string" ? value.trim().toUpperCase() : "")
    const title = text(name)
    const form = text(attributes?.Cat5) || text(attributes?.Cat1)

    if (/ROTA\s*CAPS?\b|REVOCAPS?\b|TRANSCAPS?\b/.test(title)) {
      const count = title.match(/\b(\d+)\s*[`']?S\b/)
      return { kind: "inhaler_capsule", doses_per_pack: count ? Number(count[1]) : 30 }
    }

    const injection = /^(INJECTIONS?|AMPS)$/.test(text(attributes?.Cat5)) || /^INJECTION/.test(text(attributes?.Cat1))
    if (injection && /INSULIN|\bIU\b|\d\s*IU|PENFILL|CART|CATRIDGE|SOLOSTAR|FLEX\s*(PEN|TOUCH)|KWIK\s*PEN|MIXTARD|ACTRAPID|HUMINSULIN|INSUGEN|LANTUS|RYZODEG|FIASP|NOVOMIX|NOVORAPID|HUMALOG|TRESIBA|BASALOG|GLARITUS|TOUJEO|LEVEMIR|APIDRA/.test(title)) {
      const units = insulinUnits(title)
      return units ? { kind: "insulin", units_per_pack: units } : null
    }

    return /^(CAPSULE\/TABLETS?|TABS?|TABLETS?|CAPS?|CAPSULES?)$/.test(form) ? { kind: "tablet" } : null
  }

  getCategoryRuleFields() {
    return [
      { key: "Cat6", label: "Generic category (Cat6)" },
      { key: "Cat1", label: "Form (Cat1)" },
      { key: "Cat2", label: "Therapeutic class (Cat2)" },
      { key: "Cat3", label: "Branch of medicine (Cat3)" },
      { key: "manufacturer", label: "Manufacturer" },
    ]
  }

  async validate({ credentials, settings }: IntegrationConnectionInput) {
    const url = new URL(asString(credentials.base_url))
    if (url.search || url.hash) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "API base URL must not contain a query string or fragment."
      )
    }

    const buffer = settings.default_buffer
    if (buffer !== undefined && buffer !== null && buffer !== "" && !(Number(buffer) >= 0)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Default stock buffer must be zero or more."
      )
    }

    if (settings.edition === "de" && !asString(settings.company_data_context)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Company name is required for the Distribution Edition."
      )
    }
  }

  async testConnection(
    input: IntegrationConnectionInput
  ): Promise<IntegrationTestResult> {
    const edition = this.edition(input)
    const client = this.client(input)

    try {
      if (edition === "hq") {
        const outlets = await this.fetchOutlets(client, input)
        return {
          ok: true,
          message: `Connected to GoFrugal HQ. ${outlets.length} outlet(s) found.`,
          details: {
            outlet_count: outlets.length,
            outlets: outlets.slice(0, 50).map((outlet) => ({
              id: outlet.id,
              name: outlet.name ?? null,
              status: outlet.status ?? null,
            })),
          },
        }
      }

      // Not every RPOS / DE version lists outlets; one item read proves access.
      const response = await client.get("/api/v1/items", {
        limit: 1,
        ...this.companyContext(input),
      })
      if (response.kind === "empty_body") {
        return { ok: false, message: EMPTY_RESPONSE_MESSAGE }
      }
      return {
        ok: true,
        message:
          response.kind === "no_records"
            ? "Connected to GoFrugal (no records yet)."
            : "Connected to GoFrugal.",
      }
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error ? e.message : "Connection test failed.",
      }
    }
  }

  /**
   * GoFrugal outlets (`eCommerceStores`, all pages) as external locations.
   * Read-only. Throws GoFrugalApiError on failure.
   */
  async listLocations(input: IntegrationConnectionInput): Promise<ExternalLocation[]> {
    const outlets = await this.fetchOutlets(this.client(input), input)
    return outlets.map((outlet) => ({
      external_id: String(outlet.id),
      name: outlet.name?.trim() || `Outlet ${outlet.id}`,
      code: outlet.shortName?.trim() || null,
      address: outlet.address?.trim() || null,
      city: outlet.location?.trim() || null,
      is_active: (outlet.status ?? "active").toLowerCase() === "active",
      raw: outlet as Record<string, unknown>,
    }))
  }

  /**
   * Items changed since the cursor (`itemTimeStamp`, an incremental counter),
   * including items not flagged online (`selectAll=true`). Each GoFrugal item
   * carries one `stock[]` row per outlet; those become item locations. The
   * `stock`/`mrp` values on those rows are stale on HQ (D-010) and are kept
   * only in `raw`.
   */
  async listItems(
    input: IntegrationConnectionInput,
    request: IntegrationPageRequest
  ): Promise<IntegrationPage<ExternalItem>> {
    const body = await this.fetchListPage(input, "/api/v1/items", request.page, {
      selectAll: "true",
      q: request.cursor ? `itemTimeStamp>=${request.cursor}` : undefined,
    })
    if (!body) {
      return { rows: [], next_page: null, max_cursor: null }
    }

    let cursor: string | null = null
    const rows: ExternalItem[] = []
    for (const item of body.items ?? []) {
      const externalId = toText(item.itemId)
      if (!externalId) {
        continue
      }
      const outlets = Array.isArray(item.stock) ? item.stock : []
      const firstWith = (field: string) =>
        outlets.map((row) => row[field]).find((value) => toText(value) !== null) ?? null

      const categories: ExternalAttributes = {}
      for (const field of CATEGORY_FIELDS) {
        const value = toText(firstWith(field))
        if (value !== null) {
          categories[field] = value
        }
      }
      for (const row of outlets) {
        cursor = maxOf(cursor, row.itemTimeStamp)
      }

      const itemRaw = Object.fromEntries(
        Object.entries(item).filter(([key]) => key !== "stock")
      )
      rows.push({
        external_id: externalId,
        name: toText(item.itemName) ?? toText(item.shortName) ?? `Item ${externalId}`,
        sku: toText(firstWith("itemReferenceCode")),
        barcode: toText(firstWith("itemEANcode")),
        status: toText(item.status),
        manufacturer: toText(item.manufacturer),
        tax_rate: toNumber(firstWith("taxPercentage")),
        hsn_code: toText(firstWith("hsnCode")),
        attributes: { ...pick(item, ITEM_ATTRIBUTE_FIELDS), ...categories },
        raw: itemRaw,
        locations: outlets
          .filter((row) => toText(row.outletId) !== null)
          .map((row) => ({
            location_external_id: String(row.outletId),
            sku: toText(row.itemReferenceCode),
            is_online: toFlag(row.appliesOnline),
            buffer_qty: toNumber(row.bufferStock),
            special_price: toNumber(row.onlineSpecialPrice),
            attributes: pick(row, ITEM_LOCATION_ATTRIBUTE_FIELDS),
            raw: row as Record<string, unknown>,
          })),
      })
    }

    return { rows, next_page: this.nextPage(body, request.page), max_cursor: cursor }
  }

  /**
   * Per-outlet prices changed since the cursor (`timestamp`). GoFrugal keys
   * them by `itemReferenceCode`; staging resolves that to the item.
   */
  async listPrices(
    input: IntegrationConnectionInput,
    request: IntegrationPageRequest
  ): Promise<IntegrationPage<ExternalItemPrice>> {
    const body = await this.fetchListPage(input, "/api/v1/price", request.page, {
      q: request.cursor ? `timestamp>=${request.cursor}` : undefined,
    })
    if (!body) {
      return { rows: [], next_page: null, max_cursor: null }
    }

    let cursor: string | null = null
    const rows: ExternalItemPrice[] = []
    for (const price of body.price ?? []) {
      const sku = toText(price.itemReferenceCode)
      const outlet = toText(price.outletId)
      if (!sku || !outlet) {
        continue
      }
      cursor = maxOf(cursor, price.timestamp)
      rows.push({
        item_sku: sku,
        location_external_id: outlet,
        mrp: toNumber(price.mrp),
        sale_price: toNumber(price.salePrice),
        original_price: toNumber(price.originalPrice),
        tax_rate: toNumber(price.taxPercentage),
        raw: price as Record<string, unknown>,
      })
    }

    return { rows, next_page: this.nextPage(body, request.page), max_cursor: cursor }
  }

  /** Full snapshot of stock per item × outlet × MRP (D-010: the only reliable stock source on HQ). */
  async listStock(
    input: IntegrationConnectionInput,
    request: IntegrationPageRequest
  ): Promise<IntegrationPage<ExternalStockLevel>> {
    const body = await this.fetchListPage(
      input,
      "/api/v1/itemStockByBatchPrice",
      request.page,
      {}
    )
    if (!body) {
      return { rows: [], next_page: null, max_cursor: null }
    }

    const rows: ExternalStockLevel[] = []
    for (const level of body.itemStockByBatchPrice ?? []) {
      const item = toText(level.itemId)
      const outlet = toText(level.outletId)
      if (!item || !outlet) {
        continue
      }
      rows.push({
        item_external_id: item,
        location_external_id: outlet,
        lot_key: lotKey(level.mrp),
        quantity: toNumber(level.stock) ?? 0,
        mrp: toNumber(level.mrp),
        raw: level as Record<string, unknown>,
      })
    }

    return { rows, next_page: this.nextPage(body, request.page), max_cursor: null }
  }

  /**
   * Walk-in bills from `salesHeader`, for one bill date or changed since a
   * cursor (`timestamp`, the bill's last-modified time, `YYYY-MM-DD HH:MM:SS`).
   *
   * - Bill key `outletId:billDate:billNo`: unique per outlet and date, and
   *   stable when the POS corrects the series (`referenceNumber` DB → CA/WL).
   *   The date keeps bill numbers apart across financial-year resets.
   * - Cost prices (`purchasePrice*`), GST number and the customer id are
   *   never returned; GoFrugal codes go to `attributes`.
   * - Every bill is a sale: the feed shows no returns or cancellations
   *   (Q-G47), and the prefix is kept so rules can exclude CR/RR.
   */
  async listSales(
    input: IntegrationConnectionInput,
    request: IntegrationSalesRequest
  ): Promise<IntegrationPage<ExternalSale>> {
    const q =
      "date" in request
        ? `billDate==${request.date} 00:00:00`
        : `timestamp>=${request.cursor}`
    const body = await this.fetchListPage(
      input,
      "/api/v1/salesHeader",
      request.page,
      { q },
      this.options_.sales_page_size
    )
    if (!body) {
      return { rows: [], next_page: null, max_cursor: null }
    }

    let cursor: string | null = null
    const rows: ExternalSale[] = []
    for (const bill of body.salesHeader ?? []) {
      const billNo = toText(bill.billNo)
      const outlet = toText(bill.outletId)
      const billDate = toText(bill.billDate)?.slice(0, 10) ?? null
      if (!billNo || !outlet || !billDate || !/^\d{4}-\d{2}-\d{2}$/.test(billDate)) {
        continue
      }
      const timestamp = toText(bill.timestamp)
      if (timestamp && (cursor === null || timestamp > cursor)) {
        cursor = timestamp
      }

      const attributes: ExternalAttributes = {}
      for (const field of ["prefix", "status", "salesType", "salesOrderNo"]) {
        const value = toText(bill[field])
        if (value !== null && value !== "0") {
          attributes[field] = value
        }
      }

      const details = Array.isArray(bill.billDetails) ? bill.billDetails : []
      const lines: ExternalSaleLine[] = []
      details.forEach((line, index) => {
        const item = toText(line.itemCode)
        const quantity = toNumber(line.quantity)
        if (!item || quantity === null) {
          return
        }
        const serial = toNumber(line.billSerial)
        lines.push({
          line_no: serial !== null && Number.isInteger(serial) && serial > 0 ? serial : index + 1,
          item_external_id: item,
          item_name: toText(line.itemName),
          quantity,
          unit_price: toNumber(line.sellingRate),
          mrp: toNumber(line.mrp),
          amount: toNumber(line.itemAmount),
        })
      })

      rows.push({
        external_id: `${outlet}:${billDate}:${billNo}`,
        location_external_id: outlet,
        document_number: toText(bill.referenceNumber),
        kind: SALE_KIND,
        bill_date: billDate,
        billed_at: null,
        customer_code: toText(bill.customerCode) === "0" ? null : toText(bill.customerCode),
        customer_name: toText(bill.customerName),
        customer_phone: toText(bill.customerMobileNo),
        total_amount: toNumber(bill.amount),
        discount_amount: toNumber(bill.totalDiscountAmount),
        cursor: timestamp,
        attributes,
        lines,
      })
    }

    return { rows, next_page: this.nextPage(body, request.page), max_cursor: cursor }
  }

  getCatalogProfileKeys(): string[] {
    return ["Cat6", "Cat4", "itemTaxType", "itemProductType", "appliesOnline", "Cat1"]
  }

  /** Non-drug items only: no prescription flow exists, so scheduled items stay blocked. */
  getDefaultEligibilityRule(): IntegrationEligibilityRule {
    return {
      attributes_in: {
        Cat6: ["COSMETICS", "TOILETARIES", "FOODITEM", "SUPPLEMENTS", "PHYSIOTHERAPY"],
        Cat4: ["2-Non-Scheduled", "3-Others"],
      },
    }
  }

  protected async fetchListPage(
    input: IntegrationConnectionInput,
    path: string,
    page: number,
    query: Record<string, string | undefined>,
    limit: number = this.options_.page_size
  ): Promise<GoFrugalListPage | null> {
    const response = await this.client(input, this.options_.sync_timeout_ms).get<GoFrugalListPage>(
      path,
      { page, limit, ...query, ...this.companyContext(input) }
    )
    if (response.kind === "empty_body") {
      throw new GoFrugalApiError(EMPTY_RESPONSE_MESSAGE, "invalid_response")
    }
    return response.kind === "no_records" ? null : response.body
  }

  protected nextPage(body: GoFrugalListPage, page: number): number | null {
    const totalPages = Number(body.total_pages ?? 1)
    return Number.isFinite(totalPages) && page < totalPages ? page + 1 : null
  }

  protected edition(input: IntegrationConnectionInput): GoFrugalEdition {
    return (asString(input.settings.edition) || "hq") as GoFrugalEdition
  }

  protected companyContext(input: IntegrationConnectionInput) {
    return this.edition(input) === "de"
      ? { companyDataContext: asString(input.settings.company_data_context) }
      : {}
  }

  protected client(
    input: IntegrationConnectionInput,
    timeoutMs: number = this.options_.timeout_ms
  ): GoFrugalClient {
    return new GoFrugalClient({
      base_url: asString(input.credentials.base_url),
      api_key: asString(input.credentials.api_key),
      timeout_ms: timeoutMs,
    })
  }

  protected async fetchOutlets(
    client: GoFrugalClient,
    input: IntegrationConnectionInput
  ): Promise<GoFrugalOutlet[]> {
    const outlets: GoFrugalOutlet[] = []
    for (let page = 1; page <= MAX_OUTLET_PAGES; page++) {
      const response = await client.get<GoFrugalPage>("/api/v1/eCommerceStores", {
        page,
        ...this.companyContext(input),
      })
      if (response.kind === "empty_body") {
        throw new GoFrugalApiError(EMPTY_RESPONSE_MESSAGE, "invalid_response")
      }
      if (response.kind === "no_records") {
        break
      }
      outlets.push(...(response.body.eCommerceStores ?? []))
      const totalPages = Number(response.body.total_pages ?? 1)
      if (!Number.isFinite(totalPages) || page >= totalPages) {
        break
      }
    }
    return outlets
  }
}
