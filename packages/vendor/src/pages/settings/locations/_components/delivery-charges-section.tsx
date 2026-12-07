import {
  Button,
  Container,
  Heading,
  Input,
  Label,
  Switch,
  Text,
  toast,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { fetchQuery } from "@lib/client";

type DistanceTier = {
  up_to_km: number;
  amount: number;
};

type DeliveryChargeRuleResponse = {
  rule: {
    id: string;
    seller_id: string;
    base_amount: number;
    distance_tiers: DistanceTier[];
    free_above_subtotal: number | null;
    slot_type_surcharge: { express?: number; within_12h?: number };
    is_active: boolean;
  } | null;
};

/**
 * Store-wide delivery charge rules (base fee, distance tiers, free-delivery
 * threshold, and express / within-12h surcharges).
 */
export const DeliveryChargesSection = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const { data, isPending } = useQuery({
    queryKey: ["vendor-delivery-charge-rules"],
    queryFn: async () =>
      (await fetchQuery("/vendor/delivery-slots/charge-rules", {
        method: "GET",
      })) as DeliveryChargeRuleResponse,
  });

  const [isActive, setIsActive] = useState(true);
  const [baseAmount, setBaseAmount] = useState("0");
  const [freeAbove, setFreeAbove] = useState("");
  const [expressSurcharge, setExpressSurcharge] = useState("");
  const [within12hSurcharge, setWithin12hSurcharge] = useState("");
  const [tiers, setTiers] = useState<
    Array<{ row_id: string; up_to_km: string; amount: string }>
  >([]);

  useEffect(() => {
    const rule = data?.rule;
    if (!rule) {
      return;
    }
    setIsActive(rule.is_active);
    setBaseAmount(String(rule.base_amount));
    setFreeAbove(
      rule.free_above_subtotal !== null ? String(rule.free_above_subtotal) : ""
    );
    setExpressSurcharge(
      rule.slot_type_surcharge?.express !== undefined
        ? String(rule.slot_type_surcharge.express)
        : ""
    );
    setWithin12hSurcharge(
      rule.slot_type_surcharge?.within_12h !== undefined
        ? String(rule.slot_type_surcharge.within_12h)
        : ""
    );
    setTiers(
      (rule.distance_tiers ?? []).map((tier, idx) => ({
        row_id: `tier-${tier.up_to_km}-${idx}`,
        up_to_km: String(tier.up_to_km),
        amount: String(tier.amount),
      }))
    );
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedBase = Number(baseAmount || 0);
      const parsedFree = freeAbove.trim() === "" ? null : Number(freeAbove);
      const parsedTiers: DistanceTier[] = tiers
        .filter((row) => row.up_to_km.trim() !== "")
        .map((row) => ({
          up_to_km: Number(row.up_to_km),
          amount: Number(row.amount || 0),
        }));
      const slotSurcharge: { express?: number; within_12h?: number } = {};
      if (expressSurcharge.trim() !== "") {
        slotSurcharge.express = Number(expressSurcharge);
      }
      if (within12hSurcharge.trim() !== "") {
        slotSurcharge.within_12h = Number(within12hSurcharge);
      }

      return (await fetchQuery("/vendor/delivery-slots/charge-rules", {
        method: "POST",
        body: {
          base_amount: parsedBase,
          free_above_subtotal: parsedFree,
          distance_tiers: parsedTiers,
          slot_type_surcharge: slotSurcharge,
          is_active: isActive,
        },
      })) as DeliveryChargeRuleResponse;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vendor-delivery-charge-rules"] });
      toast.success(t("stockLocations.deliveryCharges.saved"));
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  return (
    <Container className="divide-y p-0" data-testid="delivery-charges-section">
      <div className="flex items-start justify-between gap-3 px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">{t("stockLocations.deliveryCharges.header")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("stockLocations.deliveryCharges.hint")}
          </Text>
        </div>
        <div className="flex items-center gap-x-2">
          <Label htmlFor="delivery-charge-active" size="small">
            {t("stockLocations.deliveryCharges.active")}
          </Label>
          <Switch
            id="delivery-charge-active"
            checked={isActive}
            onCheckedChange={setIsActive}
          />
        </div>
      </div>

      {isPending ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("labels.loading")}
          </Text>
        </div>
      ) : (
        <div className="flex flex-col gap-y-4 px-6 py-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-y-1.5">
              <Label size="small">{t("stockLocations.deliveryCharges.baseAmount")}</Label>
              <Input
                type="number"
                min={0}
                value={baseAmount}
                onChange={(e) => setBaseAmount(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-y-1.5">
              <Label size="small">{t("stockLocations.deliveryCharges.freeAbove")}</Label>
              <Input
                type="number"
                min={0}
                placeholder="e.g. 500"
                value={freeAbove}
                onChange={(e) => setFreeAbove(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-y-1.5">
              <Label size="small">
                {t("stockLocations.deliveryCharges.expressSurcharge")}
              </Label>
              <Input
                type="number"
                min={0}
                placeholder="0"
                value={expressSurcharge}
                onChange={(e) => setExpressSurcharge(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-y-1.5">
              <Label size="small">
                {t("stockLocations.deliveryCharges.within12hSurcharge")}
              </Label>
              <Input
                type="number"
                min={0}
                placeholder="0"
                value={within12hSurcharge}
                onChange={(e) => setWithin12hSurcharge(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-y-2">
            <div className="flex items-center justify-between">
              <Label size="small">
                {t("stockLocations.deliveryCharges.distanceTiers")}
              </Label>
              <Button
                type="button"
                variant="secondary"
                size="small"
                onClick={() =>
                  setTiers((prev) => [
                    ...prev,
                    { row_id: `tier-${Date.now()}-${prev.length}`, up_to_km: "", amount: "0" },
                  ])
                }
              >
                {t("stockLocations.deliveryCharges.addTier")}
              </Button>
            </div>
            {tiers.map((tier, idx) => (
              <div key={tier.row_id} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <div className="flex flex-col gap-y-1">
                  <Label size="xsmall">
                    {t("stockLocations.deliveryCharges.upToKm")}
                  </Label>
                  <Input
                    type="number"
                    min={0.1}
                    step="0.5"
                    value={tier.up_to_km}
                    onChange={(e) =>
                      setTiers((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, up_to_km: e.target.value } : row
                        )
                      )
                    }
                  />
                </div>
                <div className="flex flex-col gap-y-1">
                  <Label size="xsmall">
                    {t("stockLocations.deliveryCharges.tierAmount")}
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    value={tier.amount}
                    onChange={(e) =>
                      setTiers((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, amount: e.target.value } : row
                        )
                      )
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="transparent"
                  size="small"
                  onClick={() =>
                    setTiers((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  {t("actions.remove")}
                </Button>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              size="small"
              isLoading={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {t("actions.save")}
            </Button>
          </div>
        </div>
      )}
    </Container>
  );
};
