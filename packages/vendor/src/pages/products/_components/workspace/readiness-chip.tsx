import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Popover, Text } from "@medusajs/ui";
import type { ProductOverviewRow } from "@mercurjs/types";

import { checksOf, readinessOf } from "../../_lib/readiness";
import { useHoverCard } from "./use-hover-card";

const TONE = {
  red: "bg-ui-tag-red-bg text-ui-tag-red-text",
  orange: "bg-ui-tag-orange-bg text-ui-tag-orange-text",
  green: "bg-ui-tag-green-bg text-ui-tag-green-text",
} as const;

/**
 * A small chip saying whether a product has what it needs ("Needs photo",
 * "2 tips", "Complete"); hovering shows the full checklist with links.
 */
export const ReadinessChip = ({ row }: { row: Pick<ProductOverviewRow, "id" | "title" | "is_live" | "missing_required" | "missing_recommended"> }) => {
  const { t } = useTranslation();
  const { pinned, close, rootProps, triggerProps, contentProps } = useHoverCard();
  const ready = readinessOf(row);
  const checks = checksOf(row);
  const required = row.missing_required;

  const label = required.length
    ? required.length === 1
      ? t(`productWorkspace.readiness.needs.${required[0]}`)
      : t("productWorkspace.readiness.needsMany", { count: required.length })
    : row.missing_recommended.length
      ? t("productWorkspace.readiness.tips", { count: row.missing_recommended.length })
      : t("productWorkspace.readiness.complete");

  return (
    <Popover {...rootProps}>
      <Popover.Anchor asChild>
        <button
          type="button"
          {...triggerProps}
          aria-label={t("productWorkspace.readiness.aria", { title: row.title, label, done: ready.done, total: ready.total })}
          className={`txt-compact-xsmall-plus inline-flex items-center gap-x-1 whitespace-nowrap rounded-full px-2 py-0.5 ${TONE[ready.tone]}`}
          data-testid={`readiness-${row.id}`}
        >
          <span aria-hidden>{ready.tone === "green" ? "✓" : ready.tone === "red" ? "!" : "○"}</span>
          {label}
        </button>
      </Popover.Anchor>
      <Popover.Content align="end" sideOffset={6} collisionPadding={16} className="w-[300px] p-0" {...contentProps}>
        <div className="border-ui-border-base flex items-start justify-between gap-x-2 border-b px-4 py-3">
          <div>
            <Text size="small" weight="plus">{t("productWorkspace.readiness.title")}</Text>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {required.length
                ? t(row.is_live ? "productWorkspace.readiness.liveMissing" : "productWorkspace.readiness.cantGoLive")
                : t("productWorkspace.doneOf", { done: ready.done, total: ready.total })}
            </Text>
          </div>
          {pinned && (
            <button type="button" onClick={close} aria-label={t("productWorkspace.stockCell.close")} className="text-ui-fg-muted hover:text-ui-fg-base txt-compact-small px-1">✕</button>
          )}
        </div>
        <ul className="px-2 py-1.5">
          {checks.map((c) => (
            <li key={c.key}>
              <Link
                to={`${row.id}?tab=${c.tab}`}
                className="hover:bg-ui-bg-base-hover txt-compact-small flex items-center justify-between gap-x-2 rounded-md px-2 py-1.5"
              >
                <span className={`flex items-center gap-x-2 ${c.ok ? "text-ui-fg-base" : c.required ? "text-ui-fg-error" : "text-ui-tag-orange-text"}`}>
                  <span aria-hidden className={`flex size-4 items-center justify-center rounded-full text-[10px] ${c.ok ? "bg-ui-tag-green-bg text-ui-tag-green-text" : c.required ? "bg-ui-tag-red-bg" : "bg-ui-tag-orange-bg"}`}>
                    {c.ok ? "✓" : c.required ? "!" : "○"}
                  </span>
                  {t(`productWorkspace.checks.${c.key}`)}
                </span>
                {!c.ok && <span className="text-ui-fg-muted txt-compact-xsmall">{t(c.required ? "productWorkspace.checks.needed" : "productWorkspace.checks.recommended")}</span>}
              </Link>
            </li>
          ))}
        </ul>
        <div className="bg-ui-bg-subtle border-ui-border-base border-t px-4 py-2">
          <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.readiness.footer")}</Text>
        </div>
      </Popover.Content>
    </Popover>
  );
};
