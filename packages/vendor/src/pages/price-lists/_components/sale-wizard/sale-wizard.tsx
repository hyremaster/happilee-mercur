import type { SaleDiscountType, SaleRule, VendorSaleDTO } from "@mercurjs/types"
import { Button, Checkbox, Heading, Input, Label, Select, Text, clx, toast } from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useEffect, useId, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { RouteFocusModal, useRouteModal } from "@components/modals"
import { useProductCategories } from "@hooks/api/categories"
import { useCustomerGroups } from "@hooks/api/customer-groups"
import { useCreateSale, useSalePreview, useUpdateSale, type SaleInput } from "@hooks/api/store-pricing"
import { fetchQuery } from "@lib/client"
import { formatMoney, parseAmount } from "@lib/store-pricing"

import { fromLocalInput, presetDates, toLocalInput } from "../../_lib/sale-format"

type Step = 1 | 2 | 3 | 4
type Preset = "now" | "weekend" | "week" | "month"
type ProductRow = { id: string; title: string; thumbnail: string | null }

const PAGE = 20

const choiceClass = (on: boolean) =>
  clx(
    "flex flex-col rounded-lg border px-3 py-2.5 text-left outline-none focus-visible:shadow-borders-focus",
    on ? "border-ui-border-interactive shadow-borders-interactive-with-active" : "border-ui-border-base hover:bg-ui-bg-base-hover"
  )

/**
 * Create or edit a sale in four steps: details, products, discount (with a
 * preview of every variant's price), review. Prices are worked out from each
 * variant's MRP; variants already cheaper are skipped unless asked.
 */
export const SaleWizard = ({ sale, productIdsHint }: { sale?: VendorSaleDTO; productIdsHint?: string[] }) => {
  const { t } = useTranslation()
  const { handleSuccess } = useRouteModal()
  const ids = { name: useId(), value: useId(), starts: useId(), ends: useId(), search: useId(), group: useId() }
  const editing = !!sale

  const [step, setStep] = useState<Step>(1)
  const [title, setTitle] = useState(sale?.title ?? "")
  const [who, setWho] = useState<"everyone" | "group">(sale?.customer_group_ids.length ? "group" : "everyone")
  const [groupIds, setGroupIds] = useState<string[]>(sale?.customer_group_ids ?? [])
  const [preset, setPreset] = useState<Preset | null>(editing ? null : "week")
  const initialDates = editing ? { starts_at: sale?.starts_at ?? null, ends_at: sale?.ends_at ?? null } : presetDates("week", new Date())
  const [startsAt, setStartsAt] = useState(toLocalInput(initialDates.starts_at))
  const [endsAt, setEndsAt] = useState(toLocalInput(initialDates.ends_at))
  const [productIds, setProductIds] = useState<string[]>(sale?.product_ids.length ? sale.product_ids : productIdsHint ?? [])
  const [discountType, setDiscountType] = useState<SaleDiscountType>(sale?.rule?.discount_type ?? "percent")
  const [discountValue, setDiscountValue] = useState(sale?.rule ? String(sale.rule.discount_value) : "10")
  const [roundDown, setRoundDown] = useState(sale?.rule?.round_down ?? true)
  const [includeUnchanged, setIncludeUnchanged] = useState(sale?.rule?.include_unchanged ?? false)

  const value = parseAmount(discountValue)
  const rule: SaleRule | null =
    value === null || value <= 0 || (discountType === "percent" && value > 100)
      ? null
      : { discount_type: discountType, discount_value: value, round_down: roundDown, include_unchanged: includeUnchanged }

  // Debounce the rule so the preview doesn't refetch on every keystroke.
  const [previewRule, setPreviewRule] = useState<SaleRule | null>(rule)
  const ruleKey = JSON.stringify(rule)
  useEffect(() => {
    const timer = setTimeout(() => setPreviewRule(rule), 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleKey])

  const preview = useSalePreview({ rule: previewRule, product_ids: productIds, exclude_price_list_id: sale?.id ?? null })
  const currency = preview.data?.currency_code ?? "inr"
  const money = (n: number | null) => formatMoney(n, currency)

  const { customer_groups: allGroups = [] } = useCustomerGroups({ limit: 100 })
  const groupNames = allGroups.filter((g: { id: string }) => groupIds.includes(g.id)).map((g: { id: string; name: string | null }) => g.name ?? g.id)
  const create = useCreateSale()
  const update = useUpdateSale(sale?.id ?? "")
  const busy = create.isPending || update.isPending

  const datesValid = !startsAt || !endsAt || new Date(endsAt).getTime() > new Date(startsAt).getTime()
  const stepError = (s: Step): string | null => {
    if (s === 1) {
      if (!title.trim()) return t("sales.wizard.errors.name")
      if (who === "group" && groupIds.length === 0) return t("sales.wizard.errors.group")
      if (!datesValid) return t("sales.wizard.errors.dates")
    }
    if (s === 2 && productIds.length === 0) return t("sales.wizard.errors.products")
    if (s === 3 && !rule) return t("sales.wizard.errors.value")
    return null
  }
  const [shownError, setShownError] = useState<string | null>(null)

  const goTo = (next: Step) => {
    for (let s = 1 as Step; s < next; s = (s + 1) as Step) {
      const err = stepError(s)
      if (err) {
        setStep(s)
        setShownError(err)
        return
      }
    }
    setShownError(null)
    setStep(next)
  }

  const submit = async (status: "active" | "draft") => {
    for (const s of [1, 2, 3] as Step[]) {
      const err = stepError(s)
      if (err) {
        setStep(s)
        setShownError(err)
        return
      }
    }
    const body: SaleInput = {
      title: title.trim(),
      status,
      starts_at: fromLocalInput(startsAt),
      ends_at: fromLocalInput(endsAt),
      customer_group_ids: who === "group" ? groupIds : [],
      rule: rule as SaleRule,
      product_ids: productIds,
    }
    try {
      const res = editing ? await update.mutateAsync(body) : await create.mutateAsync(body)
      toast.success(editing ? t("sales.wizard.updated") : t("sales.wizard.created"))
      handleSuccess(`/price-lists/${res.sale.id}`)
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t("sales.wizard.failed"))
    }
  }

  const steps: { n: Step; label: string }[] = [
    { n: 1, label: t("sales.wizard.steps.details") },
    { n: 2, label: t("sales.wizard.steps.products") },
    { n: 3, label: t("sales.wizard.steps.discount") },
    { n: 4, label: t("sales.wizard.steps.review") },
  ]
  const startsLater = !!startsAt && new Date(startsAt).getTime() > Date.now()

  return (
    <div className="flex size-full flex-col overflow-hidden" data-testid="sale-wizard">
      <RouteFocusModal.Header>
        <RouteFocusModal.Title asChild>
          <span className="sr-only">{editing ? t("sales.wizard.editTitle") : t("sales.wizard.createTitle")}</span>
        </RouteFocusModal.Title>
        <RouteFocusModal.Description className="sr-only">{t("priceLists.subtitle")}</RouteFocusModal.Description>
      </RouteFocusModal.Header>
      <RouteFocusModal.Body className="flex flex-col items-center overflow-y-auto py-8">
        <div className="flex w-full max-w-[880px] flex-col gap-6 px-6">
          <div className="flex flex-col gap-3">
            <Heading>{editing ? t("sales.wizard.editTitle") : t("sales.wizard.createTitle")}</Heading>
            <ol className="m-0 flex list-none flex-wrap gap-2 p-0">
              {steps.map((s) => (
                <li key={s.n}>
                  <Button
                    type="button"
                    size="small"
                    variant={step === s.n ? "primary" : "secondary"}
                    aria-current={step === s.n ? "step" : undefined}
                    onClick={() => goTo(s.n)}
                    data-testid={`sale-step-${s.n}`}
                  >
                    {s.n} {s.label}
                  </Button>
                </li>
              ))}
            </ol>
            {shownError && (
              <Text size="small" className="text-ui-fg-error" role="alert">
                {shownError}
              </Text>
            )}
          </div>

          {step === 1 && (
            <DetailsStep
              ids={ids}
              title={title}
              setTitle={setTitle}
              who={who}
              setWho={setWho}
              groupIds={groupIds}
              setGroupIds={setGroupIds}
              preset={preset}
              setPreset={(p) => {
                setPreset(p)
                const d = presetDates(p, new Date())
                setStartsAt(toLocalInput(d.starts_at))
                setEndsAt(toLocalInput(d.ends_at))
              }}
              startsAt={startsAt}
              setStartsAt={(v) => {
                setPreset(null)
                setStartsAt(v)
              }}
              endsAt={endsAt}
              setEndsAt={(v) => {
                setPreset(null)
                setEndsAt(v)
              }}
            />
          )}

          {step === 2 && <ProductsStep searchId={ids.search} selected={productIds} onChange={setProductIds} />}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <fieldset className="m-0 grid min-w-0 max-w-[680px] grid-cols-1 gap-2 border-0 p-0 sm:grid-cols-3">
                <legend className="txt-compact-small-plus mb-2">{t("sales.wizard.discountType")}</legend>
                {(
                  [
                    ["percent", "percent", "percentHint"],
                    ["amount_off", "amountOff", "amountOffHint"],
                    ["fixed_price", "fixed", "fixedHint"],
                  ] as const
                ).map(([type, label, hint]) => (
                  <button key={type} type="button" aria-pressed={discountType === type} onClick={() => setDiscountType(type)} className={choiceClass(discountType === type)} data-testid={`sale-discount-${type}`}>
                    <Text size="small" weight="plus">
                      {t(`sales.wizard.${label}`)}
                    </Text>
                    <Text size="xsmall" className="text-ui-fg-subtle">
                      {t(`sales.wizard.${hint}`)}
                    </Text>
                  </button>
                ))}
              </fieldset>
              <div className="flex flex-wrap items-end gap-6">
                <div className="flex w-40 flex-col gap-1.5">
                  <Label size="small" weight="plus" htmlFor={ids.value}>
                    {discountType === "percent"
                      ? t("sales.wizard.percentLabel")
                      : discountType === "amount_off"
                        ? t("sales.wizard.amountLabel")
                        : t("sales.wizard.fixedLabel")}
                  </Label>
                  <Input id={ids.value} inputMode="decimal" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} className="text-right" data-testid="sale-discount-value" />
                </div>
                <div className="flex items-center gap-2 pb-2">
                  <Checkbox id={`${ids.value}-round`} checked={roundDown} onCheckedChange={(v) => setRoundDown(v === true)} />
                  <Label size="small" htmlFor={`${ids.value}-round`}>
                    {t("sales.wizard.round")}
                  </Label>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Checkbox id={`${ids.value}-unchanged`} checked={includeUnchanged} onCheckedChange={(v) => setIncludeUnchanged(v === true)} />
                <div>
                  <Label size="small" htmlFor={`${ids.value}-unchanged`}>
                    {t("sales.wizard.includeUnchanged")}
                  </Label>
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {t("sales.wizard.includeUnchangedHint")}
                  </Text>
                </div>
              </div>
              <PreviewTable data={preview.data} isFetching={preview.isFetching} money={money} hasInput={!!previewRule && productIds.length > 0} />
            </div>
          )}

          {step === 4 && (
            <dl className="m-0 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                [t("sales.wizard.review.name"), title.trim()],
                [t("sales.wizard.review.who"), who === "group" ? t("sales.list.group", { names: groupNames.join(", ") }) : t("sales.list.everyone")],
                [t("sales.wizard.review.when"), `${startsAt ? new Date(startsAt).toLocaleString() : t("sales.wizard.presets.now")} → ${endsAt ? new Date(endsAt).toLocaleString() : t("sales.list.always")}`],
                [
                  t("sales.wizard.review.discount"),
                  rule ? t(`sales.discount.${rule.discount_type}`, { value: rule.discount_type === "percent" ? String(rule.discount_value) : money(rule.discount_value) }) : "—",
                ],
                [t("sales.wizard.review.products"), t("sales.wizard.review.productsValue", { products: productIds.length, saved: preview.data?.saved_count ?? 0 })],
                [t("sales.wizard.review.shoppers"), t("sales.wizard.review.shoppersValue")],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-col">
                  <dt className="txt-compact-xsmall text-ui-fg-subtle">{k}</dt>
                  <dd className="txt-compact-small-plus m-0">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </RouteFocusModal.Body>
      <RouteFocusModal.Footer>
        <div className="flex w-full items-center justify-between gap-2">
          <RouteFocusModal.Close asChild>
            <Button size="small" variant="transparent">
              {t("sales.wizard.cancel")}
            </Button>
          </RouteFocusModal.Close>
          <div className="flex gap-2">
            {step > 1 && (
              <Button size="small" variant="secondary" onClick={() => goTo((step - 1) as Step)}>
                {t("sales.wizard.back")}
              </Button>
            )}
            {step === 4 && !editing && (
              <Button size="small" variant="secondary" isLoading={busy} onClick={() => void submit("draft")} data-testid="sale-save-draft">
                {t("sales.wizard.saveDraft")}
              </Button>
            )}
            {step < 4 ? (
              <Button size="small" onClick={() => goTo((step + 1) as Step)} data-testid="sale-next">
                {t("sales.wizard.next")}
              </Button>
            ) : (
              <Button
                size="small"
                isLoading={busy}
                onClick={() => void submit(editing && sale?.status !== "active" ? "draft" : "active")}
                data-testid="sale-submit"
              >
                {editing ? t("sales.wizard.saveChanges") : startsLater ? t("sales.wizard.schedule") : t("sales.wizard.start")}
              </Button>
            )}
          </div>
        </div>
      </RouteFocusModal.Footer>
    </div>
  )
}

type DetailsProps = {
  ids: { name: string; starts: string; ends: string }
  title: string
  setTitle: (v: string) => void
  who: "everyone" | "group"
  setWho: (v: "everyone" | "group") => void
  groupIds: string[]
  setGroupIds: (v: string[]) => void
  preset: Preset | null
  setPreset: (p: Preset) => void
  startsAt: string
  setStartsAt: (v: string) => void
  endsAt: string
  setEndsAt: (v: string) => void
}

const DetailsStep = (p: DetailsProps) => {
  const { t } = useTranslation()
  const { customer_groups: groups = [] } = useCustomerGroups({ limit: 100 })
  const presets: Preset[] = ["now", "weekend", "week", "month"]
  return (
    <div className="flex flex-col gap-6">
      <div className="flex max-w-[420px] flex-col gap-1.5">
        <Label size="small" weight="plus" htmlFor={p.ids.name}>
          {t("sales.wizard.name")}
        </Label>
        <Input id={p.ids.name} value={p.title} maxLength={120} placeholder={t("sales.wizard.namePlaceholder")} onChange={(e) => p.setTitle(e.target.value)} data-testid="sale-name" />
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("sales.wizard.nameHint")}
        </Text>
      </div>
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="txt-compact-small-plus mb-2">{t("sales.wizard.who")}</legend>
        <div className="grid max-w-[560px] grid-cols-1 gap-2 sm:grid-cols-2">
          {(["everyone", "group"] as const).map((w) => (
            <button key={w} type="button" aria-pressed={p.who === w} onClick={() => p.setWho(w)} className={choiceClass(p.who === w)}>
              <Text size="small" weight="plus">
                {t(`sales.wizard.${w}`)}
              </Text>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {t(`sales.wizard.${w}Hint`)}
              </Text>
            </button>
          ))}
        </div>
        {p.who === "group" &&
          (groups.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle">
              {t("sales.wizard.noGroups")}
            </Text>
          ) : (
            <fieldset className="m-0 flex min-w-0 max-w-[560px] flex-col gap-1.5 border-0 p-0">
              <legend className="txt-compact-xsmall text-ui-fg-subtle mb-1.5">{t("sales.wizard.pickGroup")}</legend>
              <div className="flex flex-wrap gap-2">
                {groups.map((g: { id: string; name: string | null }) => {
                  const on = p.groupIds.includes(g.id)
                  return (
                    <Button
                      key={g.id}
                      type="button"
                      size="small"
                      variant={on ? "primary" : "secondary"}
                      aria-pressed={on}
                      onClick={() => p.setGroupIds(on ? p.groupIds.filter((x) => x !== g.id) : [...p.groupIds, g.id])}
                    >
                      {g.name ?? g.id}
                    </Button>
                  )
                })}
              </div>
            </fieldset>
          ))}
      </fieldset>
      <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className="txt-compact-small-plus mb-2">{t("sales.wizard.when")}</legend>
        <div className="flex flex-wrap gap-2">
          {presets.map((pr) => (
            <Button key={pr} type="button" size="small" variant={p.preset === pr ? "primary" : "secondary"} aria-pressed={p.preset === pr} onClick={() => p.setPreset(pr)}>
              {t(`sales.wizard.presets.${pr}`)}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-4">
          <div className="flex flex-col gap-1.5">
            <Label size="small" weight="plus" htmlFor={p.ids.starts}>
              {t("sales.wizard.starts")}
            </Label>
            <Input id={p.ids.starts} type="datetime-local" value={p.startsAt} onChange={(e) => p.setStartsAt(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label size="small" weight="plus" htmlFor={p.ids.ends}>
              {t("sales.wizard.ends")}
            </Label>
            <Input id={p.ids.ends} type="datetime-local" value={p.endsAt} onChange={(e) => p.setEndsAt(e.target.value)} />
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("sales.wizard.noEnd")}
            </Text>
          </div>
        </div>
      </fieldset>
    </div>
  )
}

const ProductsStep = ({ searchId, selected, onChange }: { searchId: string; selected: string[]; onChange: (ids: string[]) => void }) => {
  const { t } = useTranslation()
  const [text, setText] = useState("")
  const [q, setQ] = useState("")
  const [limit, setLimit] = useState(PAGE)
  const [adding, setAdding] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(text.trim())
      setLimit(PAGE)
    }, 250)
    return () => clearTimeout(timer)
  }, [text])
  const { data, isFetching } = useQuery<{ products: ProductRow[]; count: number }>({
    queryKey: ["vendor-sale-products", q, limit],
    queryFn: () => fetchQuery("/vendor/products", { method: "GET", query: { ...(q ? { q } : {}), fields: "id,title,thumbnail", limit, order: "title" } }),
    placeholderData: keepPreviousData,
  })
  const { product_categories: categories = [] } = useProductCategories({ limit: 200, fields: "id,name" })
  const set = useMemo(() => new Set(selected), [selected])
  const products = data?.products ?? []

  const addCategory = async (categoryId: string) => {
    setAdding(true)
    try {
      const res = (await fetchQuery("/vendor/products", { method: "GET", query: { category_id: [categoryId], fields: "id", limit: 1000 } })) as { products: { id: string }[] }
      onChange([...new Set([...selected, ...res.products.map((p) => p.id)])])
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
          <Label size="small" weight="plus" htmlFor={searchId}>
            {t("sales.wizard.searchProducts")}
          </Label>
          <Input id={searchId} type="search" value={text} onChange={(e) => setText(e.target.value)} data-testid="sale-product-search" />
        </div>
        <div className="w-56">
          <Select value="" onValueChange={(v) => v && void addCategory(v)} disabled={adding}>
            <Select.Trigger aria-label={t("sales.wizard.addCategory")}>
              <Select.Value placeholder={t("sales.wizard.addCategory")} />
            </Select.Trigger>
            <Select.Content>
              {categories.map((c: { id: string; name: string }) => (
                <Select.Item key={c.id} value={c.id}>
                  {c.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
        <Text size="small" className="text-ui-fg-subtle pb-2" aria-live="polite">
          {t("sales.wizard.selected", { count: selected.length })}
        </Text>
      </div>
      <ul className="border-ui-border-base m-0 flex list-none flex-col divide-y rounded-lg border p-0">
        {products.length === 0 && !isFetching && (
          <li className="px-3 py-3">
            <Text size="small" className="text-ui-fg-subtle">
              {t("sales.wizard.noProducts")}
            </Text>
          </li>
        )}
        {products.map((p) => {
          const id = `sale-product-${p.id}`
          return (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2">
              <Checkbox id={id} checked={set.has(p.id)} onCheckedChange={(v) => onChange(v === true ? [...selected, p.id] : selected.filter((x) => x !== p.id))} />
              <span className="bg-ui-bg-component size-8 shrink-0 overflow-hidden rounded">
                {p.thumbnail && <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />}
              </span>
              <Label htmlFor={id} size="small" className="min-w-0 flex-1 truncate">
                {p.title}
              </Label>
            </li>
          )
        })}
      </ul>
      {data && products.length < data.count && (
        <Button size="small" variant="secondary" className="self-start" isLoading={isFetching} onClick={() => setLimit((l) => l + PAGE)}>
          {t("sales.wizard.loadMore")}
        </Button>
      )}
    </div>
  )
}

type PreviewData = ReturnType<typeof useSalePreview>["data"]

const PreviewTable = ({ data, isFetching, money, hasInput }: { data: PreviewData; isFetching: boolean; money: (n: number | null) => string; hasInput: boolean }) => {
  const { t } = useTranslation()
  const why = (source: string | null) =>
    source === "offer"
      ? t("sales.wizard.preview.why.offer")
      : source === "pos"
        ? t("sales.wizard.preview.why.pos")
        : source === "sale"
          ? t("sales.wizard.preview.why.sale")
          : t("sales.wizard.preview.why.mrp")
  if (!hasInput) {
    return (
      <Text size="small" className="text-ui-fg-subtle">
        {t("sales.wizard.preview.pick")}
      </Text>
    )
  }
  if (!data) {
    return (
      <Text size="small" className="text-ui-fg-subtle">
        {t("sales.wizard.preview.loading")}
      </Text>
    )
  }
  return (
    <div className={clx("flex flex-col gap-2", isFetching && "opacity-60")} data-testid="sale-preview">
      <div className="border-ui-border-base overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[640px] text-left">
          <thead className="bg-ui-bg-subtle">
            <tr className="txt-compact-xsmall-plus text-ui-fg-subtle">
              <th className="px-3 py-2 font-medium">{t("sales.wizard.preview.product")}</th>
              <th className="px-2 py-2 text-right font-medium">{t("sales.wizard.preview.mrp")}</th>
              <th className="px-2 py-2 text-right font-medium">{t("sales.wizard.preview.now")}</th>
              <th className="px-2 py-2 text-right font-medium">{t("sales.wizard.preview.sale")}</th>
              <th className="px-3 py-2 font-medium">{t("sales.wizard.preview.result")}</th>
            </tr>
          </thead>
          <tbody>
            {data.lines.map((l) => (
              <tr key={l.variant_id} className="border-ui-border-base border-t">
                <td className="px-3 py-2">
                  <Text size="small" weight="plus">
                    {l.product_title}
                  </Text>
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {l.variant_title}
                  </Text>
                </td>
                <td className="px-2 py-2 text-right">
                  <Text size="small">{money(l.mrp)}</Text>
                </td>
                <td className="px-2 py-2 text-right">
                  <Text size="small">{money(l.current_price)}</Text>
                </td>
                <td className="px-2 py-2 text-right">
                  <Text size="small" weight="plus">
                    {money(l.sale_price)}
                  </Text>
                </td>
                <td className="px-3 py-2">
                  <Text size="xsmall" className={l.lowers_price ? "text-ui-tag-green-text" : "text-ui-tag-orange-text"}>
                    {l.mrp === null
                      ? t("sales.wizard.preview.noMrp")
                      : l.lowers_price
                        ? t("sales.wizard.preview.saves", { amount: money((l.current_price ?? 0) - (l.sale_price ?? 0)) })
                        : t("sales.wizard.preview.noChange", { price: money(l.current_price), why: why(l.current_source) })}
                  </Text>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Text size="small" className="text-ui-fg-subtle">
        {t("sales.wizard.preview.summary", { lowered: data.lowered_count, total: data.lines.length })}
      </Text>
    </div>
  )
}
