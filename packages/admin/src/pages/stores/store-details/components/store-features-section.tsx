import {
  ResolvedStoreFeaturesResponse,
  StoreFeatureKey,
  StoreFeatureOverridesInput,
} from "@mercurjs/types";
import {
  Badge,
  Button,
  Container,
  Heading,
  Select,
  Text,
  toast,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { fetchQuery } from "../../../../lib/client";

type FeatureChoice = "inherit" | "on" | "off";

const FEATURE_META: { key: StoreFeatureKey; label: string; hint: string }[] = [
  {
    key: StoreFeatureKey.BRANDS,
    label: "Brands",
    hint: "Brand catalogue, logos, and product brand assignment",
  },
  {
    key: StoreFeatureKey.MEGA_MENU,
    label: "Navigation & Mega Menu",
    hint: "Category display settings and multi-column mega menu",
  },
  {
    key: StoreFeatureKey.HOME_BUILDER,
    label: "Home & Page Sections",
    hint: "Dynamic storefront homepage banners, tiles, and product rails",
  },
  {
    key: StoreFeatureKey.DELIVERY_SLOTS,
    label: "Delivery Slots",
    hint: "Scheduled time slots, overrides, and within-12h window",
  },
  {
    key: StoreFeatureKey.DELIVERY_CHARGE_RULES,
    label: "Delivery Charge Rules",
    hint: "Distance tiers, free-above threshold, and slot surcharges",
  },
  {
    key: StoreFeatureKey.PRODUCT_SALE_RULES,
    label: "Order Limits & Return Rules",
    hint: "Per-product min/max quantity and returnability overrides",
  },
  {
    key: StoreFeatureKey.ERP_INTEGRATIONS,
    label: "ERP / POS Integrations",
    hint: "External catalogue, inventory, and sales sync",
  },
  {
    key: StoreFeatureKey.REFILL_REMINDERS,
    label: "Refill Reminders",
    hint: "Chronic medicine refill cadence, review queue, and WhatsApp reminders",
  },
];

export const StoreFeaturesSection = ({ sellerId }: { sellerId: string }) => {
  const queryClient = useQueryClient();
  const [choices, setChoices] = useState<Record<StoreFeatureKey, FeatureChoice>>(
    {} as Record<StoreFeatureKey, FeatureChoice>,
  );

  const { data, isPending } = useQuery<ResolvedStoreFeaturesResponse>({
    queryKey: ["admin-seller-features", sellerId],
    queryFn: () =>
      fetchQuery(`/admin/sellers/${sellerId}/features`, { method: "GET" }),
  });

  useEffect(() => {
    if (!data) return;
    const next = {} as Record<StoreFeatureKey, FeatureChoice>;
    for (const { key } of FEATURE_META) {
      const ov = data.overrides?.[key];
      next[key] = ov === true ? "on" : ov === false ? "off" : "inherit";
    }
    setChoices(next);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const overrides: StoreFeatureOverridesInput = {};
      for (const { key } of FEATURE_META) {
        const choice = choices[key] ?? "inherit";
        overrides[key] =
          choice === "on" ? true : choice === "off" ? false : null;
      }
      return fetchQuery(`/admin/sellers/${sellerId}/features`, {
        method: "POST",
        body: { overrides },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["admin-seller-features", sellerId],
      });
      toast.success("Store feature overrides saved.");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to update store feature overrides.");
    },
  });

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading level="h2">Store Features (UI)</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Industry:{" "}
            <span className="font-medium capitalize">
              {data?.industry ?? "unset"}
            </span>
          </Text>
        </div>
        <Button
          size="small"
          isLoading={saveMutation.isPending}
          disabled={isPending || !data}
          onClick={() => saveMutation.mutate()}
        >
          Save
        </Button>
      </div>

      <div className="divide-y px-6">
        {isPending || !data ? (
          <div className="py-4">
            <Text size="small" className="text-ui-fg-subtle">
              Loading feature flags...
            </Text>
          </div>
        ) : (
          FEATURE_META.map(({ key, label, hint }) => {
            const defaultVal = Boolean(data.defaults[key]);
            const choice = choices[key] ?? "inherit";
            const effective =
              choice === "on"
                ? true
                : choice === "off"
                  ? false
                  : defaultVal;

            return (
              <div
                key={key}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Text size="small" weight="plus">
                      {label}
                    </Text>
                    <Badge size="2xsmall" color={effective ? "green" : "grey"}>
                      {effective ? "On" : "Off"}
                    </Badge>
                    {choice !== "inherit" && (
                      <Badge size="2xsmall" color="blue">
                        Override
                      </Badge>
                    )}
                  </div>
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {hint}
                  </Text>
                </div>

                <div className="w-44 shrink-0">
                  <Select
                    size="small"
                    value={choice}
                    onValueChange={(v) =>
                      setChoices((prev) => ({
                        ...prev,
                        [key]: v as FeatureChoice,
                      }))
                    }
                  >
                    <Select.Trigger>
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Item value="inherit">
                        Inherit ({defaultVal ? "On" : "Off"})
                      </Select.Item>
                      <Select.Item value="on">Force On</Select.Item>
                      <Select.Item value="off">Force Off</Select.Item>
                    </Select.Content>
                  </Select>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Container>
  );
};
