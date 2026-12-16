import type { VendorProductPricingResponse, VendorVariantPricing } from "@mercurjs/types"
import { Button, Input, Label, Text, clx, toast } from "@medusajs/ui"
import { useEffect, useRef } from "react"
import { useFieldArray, useForm, useWatch } from "react-hook-form"
import { useTranslation } from "react-i18next"

import { RouteDrawer, useRouteModal } from "@components/modals"
import { KeyboundForm } from "@components/utilities/keybound-form"
import { useSetProductPricing } from "@hooks/api/store-pricing"
import { formatMoney, parseAmount, pctOff, previewPays, priceForPct, priceRowError } from "@lib/store-pricing"

import { providerName } from "../_components/product-pricing-section/provider"

type Row = { variant_id: string; mrp: string; offer: string }
type FormValues = { variants: Row[] }

const toText = (n: number | null) => (n === null ? "" : String(n))

/**
 * Edit each variant's MRP and selling price. A POS-synced variant's MRP comes
 * from the POS; its own price is a web-only price that must be below the POS
 * price. Errors show as you type, with the same rules the server checks.
 */
export const PricingEdit = ({
  productId,
  pricing,
  focusVariantId,
}: {
  productId: string
  pricing: VendorProductPricingResponse
  focusVariantId?: string
}) => {
  const { t } = useTranslation()
  const { handleSuccess } = useRouteModal()
  const { mutateAsync, isPending } = useSetProductPricing(productId)
  const currency = pricing.currency_code
  const money = (n: number | null) => formatMoney(n, currency)
  const byId = new Map(pricing.variants.map((v) => [v.variant_id, v]))

  const form = useForm<FormValues>({
    defaultValues: {
      variants: pricing.variants.map((v) => ({ variant_id: v.variant_id, mrp: toText(v.mrp), offer: toText(v.manual_offer_price) })),
    },
  })
  const { fields } = useFieldArray({ control: form.control, name: "variants" })
  const rows = useWatch({ control: form.control, name: "variants" }) ?? []

  const focusRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    focusRef.current?.scrollIntoView({ block: "center" })
  }, [])

  const stateOf = (row: Row, v: VendorVariantPricing) => ({
    mrp: parseAmount(row.mrp),
    offer: parseAmount(row.offer),
    savedOffer: v.manual_offer_price,
    synced: v.synced_selling_price,
    isPos: v.is_pos_synced,
    savedMrp: v.mrp,
  })
  const errors = rows.map((row) => {
    const v = byId.get(row.variant_id)
    return v ? priceRowError(stateOf(row, v)) : null
  })
  const hasErrors = errors.some((e) => e !== null)

  const errorText = (code: NonNullable<(typeof errors)[number]>, row: Row, v: VendorVariantPricing) =>
    t(`storePricing.edit.errors.${code}`, {
      mrp: money(parseAmount(row.mrp)),
      pos: money(v.synced_selling_price),
      provider: providerName(t, v.pos_provider_id),
    })

  const handleSubmit = form.handleSubmit(async (values) => {
    if (hasErrors) {
      toast.error(t("storePricing.edit.fixFirst"))
      return
    }
    const variants = values.variants.flatMap((row) => {
      const v = byId.get(row.variant_id)
      if (!v) return []
      const mrp = parseAmount(row.mrp)
      const offer = parseAmount(row.offer)
      const mrpChanged = !v.is_pos_synced && mrp !== v.mrp
      if (!mrpChanged && offer === v.manual_offer_price) return []
      return [{ variant_id: row.variant_id, ...(mrpChanged ? { mrp } : {}), offer_price: offer }]
    })
    if (!variants.length) {
      handleSuccess()
      return
    }
    try {
      await mutateAsync({ variants })
      toast.success(t("storePricing.edit.saved"))
      handleSuccess()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t("storePricing.edit.saveFailed"))
    }
  })

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm onSubmit={handleSubmit} className="flex h-full flex-col overflow-hidden">
        <RouteDrawer.Body className="flex flex-col gap-y-4 overflow-y-auto">
          {fields.map((field, index) => {
            const v = byId.get(field.variant_id)
            const row = rows[index]
            if (!v || !row) return null
            const provider = providerName(t, v.pos_provider_id)
            const st = stateOf(row, v)
            const err = errors[index]
            const effectiveOffer = err ? v.manual_offer_price : st.offer
            const pays = previewPays({ mrp: st.mrp, offer: effectiveOffer, synced: v.synced_selling_price, sale: v.public_sale?.amount ?? null })
            const pct = pctOff(st.mrp, pays.price)
            const offerPct = st.offer !== null && st.mrp ? String(pctOff(st.mrp, st.offer)) : ""
            const ids = { mrp: `mrp-${v.variant_id}`, offer: `offer-${v.variant_id}`, pct: `pct-${v.variant_id}` }
            return (
              <div
                key={field.id}
                ref={field.variant_id === focusVariantId ? focusRef : undefined}
                className={clx("flex flex-col gap-3 rounded-lg border p-4", field.variant_id === focusVariantId ? "border-ui-border-interactive" : "border-ui-border-base")}
                data-testid={`pricing-edit-${v.variant_id}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Text size="small" weight="plus">
                    {v.title}
                  </Text>
                  <Text size="small" className="text-ui-fg-subtle" aria-live="polite">
                    {pct > 0
                      ? t("storePricing.edit.willPayOff", { price: money(pays.price), pct })
                      : t("storePricing.edit.willPay", { price: money(pays.price) })}
                  </Text>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <Label size="small" weight="plus" htmlFor={ids.mrp}>
                      {t("storePricing.edit.mrp")}
                    </Label>
                    <Input id={ids.mrp} inputMode="decimal" disabled={v.is_pos_synced} {...form.register(`variants.${index}.mrp`)} className="text-right" />
                    {v.is_pos_synced && (
                      <Text size="xsmall" className="text-ui-fg-subtle">
                        {t("storePricing.edit.mrpFromPos", { provider })}
                      </Text>
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label size="small" weight="plus" htmlFor={ids.offer}>
                      {v.is_pos_synced ? t("storePricing.edit.webOnly") : t("storePricing.edit.selling")}
                    </Label>
                    <Input
                      id={ids.offer}
                      inputMode="decimal"
                      placeholder={
                        v.synced_selling_price !== null
                          ? t("storePricing.edit.webOnlyPlaceholder", { provider, price: money(v.synced_selling_price) })
                          : t("storePricing.edit.sellingPlaceholder")
                      }
                      aria-invalid={!!err}
                      {...form.register(`variants.${index}.offer`)}
                      className="text-right"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label size="small" weight="plus" htmlFor={ids.pct}>
                      {t("storePricing.edit.pct")}
                    </Label>
                    <Input
                      id={ids.pct}
                      inputMode="numeric"
                      value={offerPct}
                      onChange={(e) => {
                        const p = parseAmount(e.target.value)
                        form.setValue(`variants.${index}.offer`, p === null || st.mrp === null ? "" : String(priceForPct(st.mrp, p)), { shouldDirty: true })
                      }}
                      className="text-right"
                    />
                  </div>
                </div>
                {v.synced_selling_price !== null && (
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {t("storePricing.edit.posHint", { provider, price: money(v.synced_selling_price) })}
                  </Text>
                )}
                {v.offer_overridden_by_pos && (
                  <Text size="xsmall" className="text-ui-tag-orange-text">
                    {t("storePricing.notices.undercut", { offer: money(v.manual_offer_price), pos: money(v.synced_selling_price), provider })}
                  </Text>
                )}
                {err && (
                  <Text size="xsmall" className="text-ui-fg-error" role="alert">
                    {errorText(err, row, v)}
                  </Text>
                )}
                {v.public_sale && pays.source === "sale" && (
                  <Text size="xsmall" className="text-ui-fg-interactive">
                    {t("storePricing.edit.saleNote", { title: v.public_sale.title, price: money(v.public_sale.amount) })}
                  </Text>
                )}
                {row.offer !== "" && (
                  <Button
                    type="button"
                    size="small"
                    variant="transparent"
                    className="self-start"
                    onClick={() => form.setValue(`variants.${index}.offer`, "", { shouldDirty: true })}
                  >
                    {t("storePricing.edit.remove")}
                  </Button>
                )}
              </div>
            )
          })}
        </RouteDrawer.Body>
        <RouteDrawer.Footer>
          <div className="flex items-center justify-end gap-x-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary">
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>
            <Button size="small" type="submit" isLoading={isPending} disabled={hasErrors} data-testid="pricing-edit-save">
              {t("storePricing.edit.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  )
}
