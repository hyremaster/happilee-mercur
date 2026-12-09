import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Input, Select, Text, toast } from "@medusajs/ui";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import * as zod from "zod";

import { Form } from "@components/common/form";
import { RouteDrawer, useRouteModal } from "@components/modals";
import { KeyboundForm } from "@components/utilities/keybound-form";
import {
  ResolvedSaleRules,
  SaleRules,
  useUpdateProductSaleRules,
} from "../_components/product-sale-rules-section/use-sale-rules";

const SYNCED = "synced";

/** Empty text: no override. */
const quantity = zod
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 10000));
const days = zod
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= 365));
const flag = zod.enum([SYNCED, "yes", "no"]);

const SaleRulesSchema = zod.object({
  min_order_qty: quantity,
  max_order_qty: quantity,
  return_days: days,
  is_returnable: flag,
  is_cancellable: flag,
});

type SaleRulesForm = zod.infer<typeof SaleRulesSchema>;

const toText = (value: number | null) => (value === null ? "" : String(value));
const toFlag = (value: boolean | null) => (value === null ? SYNCED : value ? "yes" : "no");
const fromText = (value: string) => (value.trim() === "" ? null : Number(value));
const fromFlag = (value: string) => (value === SYNCED ? null : value === "yes");

export const ProductSaleRulesForm = ({
  productId,
  productTitle,
  rules,
}: {
  productId: string;
  productTitle: string;
  rules: ResolvedSaleRules;
}) => {
  const { t } = useTranslation();
  const { handleSuccess } = useRouteModal();
  const { mutateAsync, isPending } = useUpdateProductSaleRules(productId);

  const form = useForm<SaleRulesForm>({
    defaultValues: {
      min_order_qty: toText(rules.overrides.min_order_qty),
      max_order_qty: toText(rules.overrides.max_order_qty),
      return_days: toText(rules.overrides.return_days),
      is_returnable: toFlag(rules.overrides.is_returnable),
      is_cancellable: toFlag(rules.overrides.is_cancellable),
    },
    resolver: zodResolver(SaleRulesSchema),
  });

  const handleSubmit = form.handleSubmit(async (values) => {
    const overrides: SaleRules = {
      min_order_qty: fromText(values.min_order_qty),
      max_order_qty: fromText(values.max_order_qty),
      return_days: fromText(values.return_days),
      is_returnable: fromFlag(values.is_returnable),
      is_cancellable: fromFlag(values.is_cancellable),
    };
    await mutateAsync(overrides, {
      onSuccess: () => {
        toast.success(t("products.saleRules.edit.toasts.success", { title: productTitle }));
        handleSuccess();
      },
      onError: (error) => toast.error(error.message),
    });
  });

  const syncedHint = (value: string | null) =>
    value === null ? null : (
      <Text size="small" className="text-ui-fg-subtle">
        {t("products.saleRules.edit.syncedValue", { value })}
      </Text>
    );

  const yesNo = (value: boolean | null) =>
    value === null ? null : value ? t("products.saleRules.values.yes") : t("products.saleRules.values.no");

  const numberField = (
    name: "min_order_qty" | "max_order_qty" | "return_days",
    label: string,
    synced: number | null
  ) => (
    <Form.Field
      control={form.control}
      name={name}
      render={({ field }) => (
        <Form.Item>
          <Form.Label optional>{label}</Form.Label>
          <Form.Control>
            <Input {...field} inputMode="numeric" data-testid={`sale-rules-${name}`} />
          </Form.Control>
          {syncedHint(synced === null ? null : String(synced))}
          <Form.ErrorMessage />
        </Form.Item>
      )}
    />
  );

  const flagField = (name: "is_returnable" | "is_cancellable", label: string, synced: boolean | null) => (
    <Form.Field
      control={form.control}
      name={name}
      render={({ field: { onChange, ref, ...field } }) => (
        <Form.Item>
          <Form.Label>{label}</Form.Label>
          <Form.Control>
            <Select {...field} onValueChange={onChange}>
              <Select.Trigger ref={ref} data-testid={`sale-rules-${name}`}>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value={SYNCED}>{t("products.saleRules.edit.useSynced")}</Select.Item>
                <Select.Item value="yes">{t("products.saleRules.values.yes")}</Select.Item>
                <Select.Item value="no">{t("products.saleRules.values.no")}</Select.Item>
              </Select.Content>
            </Select>
          </Form.Control>
          {syncedHint(yesNo(synced))}
          <Form.ErrorMessage />
        </Form.Item>
      )}
    />
  );

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm onSubmit={handleSubmit} className="flex h-full flex-col">
        <RouteDrawer.Body>
          <div className="flex flex-col gap-y-4">
            <Text size="small" className="text-ui-fg-subtle">
              {t("products.saleRules.edit.hint")}
            </Text>
            {numberField("min_order_qty", t("products.saleRules.fields.minQty"), rules.synced.min_order_qty)}
            {numberField("max_order_qty", t("products.saleRules.fields.maxQty"), rules.synced.max_order_qty)}
            {flagField("is_returnable", t("products.saleRules.fields.returnable"), rules.synced.is_returnable)}
            {numberField("return_days", t("products.saleRules.fields.returnDays"), rules.synced.return_days)}
            {flagField("is_cancellable", t("products.saleRules.fields.cancellable"), rules.synced.is_cancellable)}
          </div>
        </RouteDrawer.Body>
        <RouteDrawer.Footer>
          <div className="flex items-center justify-end gap-x-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary">
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>
            <Button size="small" type="submit" isLoading={isPending}>
              {t("actions.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  );
};
