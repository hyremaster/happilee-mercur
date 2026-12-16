import { EllipsisHorizontal, ExclamationCircle, PencilSquare, SquareTwoStack, Trash, XCircle } from "@medusajs/icons"
import { Badge, Button, Container, DropdownMenu, Heading, IconButton, Text, toast, usePrompt } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, Outlet, useNavigate, useParams } from "react-router-dom"

import { SingleColumnPage } from "@components/layout/pages"
import { useDeleteSale, useDuplicateSale, useEndSale, useSale } from "@hooks/api/store-pricing"
import { formatMoney } from "@lib/store-pricing"

import { useSaleText } from "../price-list-list-page"

const STATE_COLOR = { running: "green", upcoming: "blue", draft: "grey", ended: "grey" } as const

/** One sale: what it gives, who gets it, when, and each variant's price. */
const Root = ({ children }: { children?: ReactNode }) => {
  const { id } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const prompt = usePrompt()
  const { data, isPending, isError, error } = useSale(id!)
  const currency = data?.currency_code ?? "inr"
  const text = useSaleText(currency)
  const money = (n: number | null) => formatMoney(n, currency)
  const duplicate = useDuplicateSale()
  const end = useEndSale()
  const remove = useDeleteSale()

  if (isError) {
    throw error
  }
  if (isPending || !data) {
    return null
  }
  const { sale, lines } = data
  const fail = (e: unknown) => toast.error(e instanceof Error && e.message ? e.message : t("sales.detail.failed"))

  const onDuplicate = async () => {
    try {
      const res = await duplicate.mutateAsync(sale.id)
      toast.success(t("sales.detail.duplicated"))
      navigate(`/price-lists/${res.sale.id}`)
    } catch (e) {
      fail(e)
    }
  }
  const onEnd = async () => {
    const ok = await prompt({
      title: t("sales.detail.endTitle", { title: sale.title }),
      description: t("sales.detail.endBody"),
      confirmText: t("sales.detail.end"),
      cancelText: t("actions.cancel"),
    })
    if (!ok) return
    try {
      await end.mutateAsync(sale.id)
      toast.success(t("sales.detail.ended"))
    } catch (e) {
      fail(e)
    }
  }
  const onDelete = async () => {
    const ok = await prompt({
      title: t("sales.detail.deleteTitle", { title: sale.title }),
      description: t("sales.detail.deleteBody"),
      confirmText: t("sales.detail.delete"),
      cancelText: t("actions.cancel"),
      variant: "danger",
    })
    if (!ok) return
    try {
      await remove.mutateAsync(sale.id)
      toast.success(t("sales.detail.deleted"))
      navigate("/price-lists", { replace: true })
    } catch (e) {
      fail(e)
    }
  }

  return (
    <SingleColumnPage>
      {children ?? (
        <>
          <Container className="flex flex-col gap-4 px-6 py-4" data-testid="sale-detail">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Heading>{sale.title}</Heading>
                  <Badge size="2xsmall" color={STATE_COLOR[sale.state]}>
                    {t(`sales.states.${sale.state}`)}
                  </Badge>
                </div>
                <Text size="small" className="text-ui-fg-subtle">
                  {text.offer(sale)}
                </Text>
              </div>
              <div className="flex items-center gap-2">
                <Button size="small" variant="secondary" asChild>
                  <Link to="edit" data-testid="sale-edit">
                    <PencilSquare />
                    {t("sales.detail.edit")}
                  </Link>
                </Button>
                <DropdownMenu>
                  <DropdownMenu.Trigger asChild>
                    <IconButton size="small" variant="transparent" aria-label={t("actions.more", { defaultValue: "More" })}>
                      <EllipsisHorizontal />
                    </IconButton>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end">
                    {sale.rule && (
                      <DropdownMenu.Item className="gap-x-2" onClick={() => void onDuplicate()}>
                        <SquareTwoStack className="text-ui-fg-subtle" />
                        {t("sales.detail.duplicate")}
                      </DropdownMenu.Item>
                    )}
                    {(sale.state === "running" || sale.state === "upcoming") && (
                      <DropdownMenu.Item className="gap-x-2" onClick={() => void onEnd()}>
                        <XCircle className="text-ui-fg-subtle" />
                        {t("sales.detail.end")}
                      </DropdownMenu.Item>
                    )}
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item className="gap-x-2" onClick={() => void onDelete()}>
                      <Trash className="text-ui-fg-subtle" />
                      {t("sales.detail.delete")}
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu>
              </div>
            </div>
            <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <dt className="txt-compact-xsmall text-ui-fg-subtle">{t("sales.wizard.review.who")}</dt>
                <dd className="txt-compact-small m-0">{text.who(sale)}</dd>
              </div>
              <div>
                <dt className="txt-compact-xsmall text-ui-fg-subtle">{t("sales.wizard.review.when")}</dt>
                <dd className="txt-compact-small m-0">
                  {text.when(sale)}
                  {text.whenSub(sale) && <span className="text-ui-fg-muted"> · {text.whenSub(sale)}</span>}
                </dd>
              </div>
              <div>
                <dt className="txt-compact-xsmall text-ui-fg-subtle">{t("sales.wizard.review.products")}</dt>
                <dd className="txt-compact-small m-0">{t("sales.list.variants", { count: sale.priced_variant_count })}</dd>
              </div>
            </dl>
            {sale.mrp_changed_variant_count > 0 && (
              <Text size="small" className="text-ui-tag-orange-text flex items-start gap-1.5">
                <ExclamationCircle className="mt-0.5 shrink-0" />
                {t("sales.detail.mrpChanged", { count: sale.mrp_changed_variant_count })}
              </Text>
            )}
            {!sale.rule && (
              <Text size="small" className="text-ui-fg-subtle">
                {t("sales.detail.legacy")}
              </Text>
            )}
          </Container>
          <Container className="divide-y p-0">
            <div className="px-6 py-4">
              <Heading level="h2">{t("sales.detail.products")}</Heading>
            </div>
            {lines.length === 0 ? (
              <Text size="small" className="text-ui-fg-subtle px-6 py-4">
                {t("sales.detail.noLines")}
              </Text>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left">
                  <thead>
                    <tr className="txt-compact-xsmall-plus text-ui-fg-subtle">
                      <th className="px-6 py-2 font-medium">{t("sales.wizard.preview.product")}</th>
                      <th className="px-2 py-2 text-right font-medium">{t("sales.wizard.preview.mrp")}</th>
                      <th className="px-2 py-2 text-right font-medium">{t("sales.wizard.preview.sale")}</th>
                      <th className="px-6 py-2 text-right font-medium">{t("sales.detail.without")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.variant_id} className="border-ui-border-base border-t">
                        <td className="px-6 py-2">
                          <Link to={`/products/${l.product_id}`} className="txt-compact-small-plus text-ui-fg-base hover:text-ui-fg-interactive">
                            {l.product_title}
                          </Link>
                          <Text size="xsmall" className="text-ui-fg-subtle">
                            {l.variant_title}
                          </Text>
                        </td>
                        <td className="px-2 py-2 text-right">
                          <Text size="small">{money(l.mrp)}</Text>
                        </td>
                        <td className="px-2 py-2 text-right">
                          <Text size="small" weight="plus">
                            {money(l.sale_price)}
                          </Text>
                        </td>
                        <td className="px-6 py-2 text-right">
                          <Text size="small" className="text-ui-fg-subtle">
                            {money(l.current_price)}
                          </Text>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Container>
        </>
      )}
      <Outlet />
    </SingleColumnPage>
  )
}

export const PriceListDetailPage = Object.assign(Root, {})
