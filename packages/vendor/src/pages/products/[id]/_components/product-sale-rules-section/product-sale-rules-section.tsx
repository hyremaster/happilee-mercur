import { PencilSquare } from "@medusajs/icons";
import { Container, Heading, Text } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { ActionMenu } from "@components/common/action-menu";
import { SectionRow } from "@components/common/section";
import { useProductDetailContext } from "../../context";
import { SaleRules, useProductSaleRules } from "./use-sale-rules";

/**
 * Quantity limits and return terms (FR-CART-004, FR-RET-001). Values come
 * from the catalogue sync unless the store set its own.
 */
export const ProductSaleRulesSection = () => {
  const { product } = useProductDetailContext();
  const { t } = useTranslation();
  const { data, isError, error } = useProductSaleRules(product.id);

  if (isError) {
    throw error;
  }

  const yesNo = (value: boolean | null) =>
    value === null
      ? t("products.saleRules.values.notSet")
      : value
        ? t("products.saleRules.values.yes")
        : t("products.saleRules.values.no");

  const display = (rules: SaleRules, key: keyof SaleRules): string => {
    switch (key) {
      case "min_order_qty":
        return String(rules.min_order_qty ?? 1);
      case "max_order_qty":
        return rules.max_order_qty === null
          ? t("products.saleRules.values.noLimit")
          : String(rules.max_order_qty);
      case "return_days":
        return rules.return_days === null
          ? t("products.saleRules.values.notSet")
          : t("products.saleRules.values.days", { count: rules.return_days });
      case "is_returnable":
        return yesNo(rules.is_returnable);
      case "is_cancellable":
        return yesNo(rules.is_cancellable);
    }
  };

  const rows: { key: keyof SaleRules; label: string }[] = [
    { key: "min_order_qty", label: t("products.saleRules.fields.minQty") },
    { key: "max_order_qty", label: t("products.saleRules.fields.maxQty") },
    { key: "is_returnable", label: t("products.saleRules.fields.returnable") },
    { key: "return_days", label: t("products.saleRules.fields.returnDays") },
    { key: "is_cancellable", label: t("products.saleRules.fields.cancellable") },
  ];

  const sourceOf = (key: keyof SaleRules) => {
    if (!data) {
      return null;
    }
    if (data.overrides[key] !== null) {
      return t("products.saleRules.source.override");
    }
    return data.synced[key] !== null ? t("products.saleRules.source.synced") : null;
  };

  return (
    <Container className="divide-y p-0" data-testid="product-sale-rules-section">
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">{t("products.saleRules.header")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("products.saleRules.hint")}
          </Text>
        </div>
        <ActionMenu
          groups={[
            {
              actions: [{ label: t("actions.edit"), to: "sale-rules", icon: <PencilSquare /> }],
            },
          ]}
        />
      </div>
      {rows.map(({ key, label }) => {
        const source = sourceOf(key);
        return (
          <SectionRow
            key={key}
            title={label}
            value={
              data ? (
                <div className="flex flex-col">
                  <Text size="small" leading="compact">
                    {display(data.effective, key)}
                  </Text>
                  {source && (
                    <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
                      {source}
                    </Text>
                  )}
                </div>
              ) : null
            }
          />
        );
      })}
    </Container>
  );
};
