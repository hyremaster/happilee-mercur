import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Select,
  Switch,
  Table,
  Text,
  toast,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useMe } from "@hooks/api/members";
import { fetchQuery } from "@lib/client";

type SlotTemplateRow = {
  id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  cutoff_minutes: number;
  capacity: number;
  type: "standard" | "express";
  is_active: boolean;
};

type SlotOverrideRow = {
  id: string;
  date: string;
  is_closed: boolean;
  capacity_override: number | null;
};

type TodayCapacitySlot = {
  key: string;
  start_time: string;
  end_time: string;
  type: "standard" | "express";
  capacity: number;
  booked: number;
  active_holds: number;
  remaining: number;
  available: boolean;
  reason?: string;
};

type LocationSlotsPayload = {
  stock_location_id: string;
  timezone: string;
  prep_minutes: number;
  within12h_capacity: number | null;
  templates: SlotTemplateRow[];
  overrides: SlotOverrideRow[];
  today_capacity: {
    date: string;
    is_closed: boolean;
    slots: TodayCapacitySlot[];
    within_12h: {
      key: string;
      deadline_date: string;
      ends_at: string;
      capacity: number;
      booked: number;
      active_holds: number;
      remaining: number;
    } | null;
  };
};

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/**
 * Per-branch delivery slots management:
 * today's live capacity, branch prep/within-12h settings, weekly templates,
 * and date overrides / holidays.
 */
export const LocationDeliverySlotsSection = ({
  locationId,
}: {
  locationId: string;
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;

  const queryKey = ["vendor-location-delivery-slots", locationId];
  const { data, isPending } = useQuery({
    queryKey,
    enabled: !!locationId,
    queryFn: async () =>
      (await fetchQuery(`/vendor/delivery-slots/locations/${locationId}`, {
        method: "GET",
      })) as LocationSlotsPayload,
  });

  // Branch prep + within-12h capacity form
  const [prepMinutes, setPrepMinutes] = useState("45");
  const [within12hCap, setWithin12hCap] = useState("");

  useEffect(() => {
    if (!data) {
      return;
    }
    setPrepMinutes(String(data.prep_minutes ?? 45));
    setWithin12hCap(
      data.within12h_capacity !== null && data.within12h_capacity !== undefined
        ? String(data.within12h_capacity)
        : ""
    );
  }, [data]);

  // Add/update template form
  const [weekday, setWeekday] = useState("1");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("12:00");
  const [cutoffMinutes, setCutoffMinutes] = useState("60");
  const [capacity, setCapacity] = useState("10");
  const [slotType, setSlotType] = useState<"standard" | "express">("standard");

  // Add/update date override form
  const [overrideDate, setOverrideDate] = useState("");
  const [overrideClosed, setOverrideClosed] = useState(true);
  const [overrideCapacity, setOverrideCapacity] = useState("");

  const saveBranchSettings = useMutation({
    mutationFn: async () => {
      if (!sellerId) {
        return;
      }
      await fetchQuery(`/vendor/store-onboarding/${sellerId}/locations/${locationId}`, {
        method: "POST",
        body: {
          prep_minutes: Number(prepMinutes || 45),
          within12h_capacity:
            within12hCap.trim() === "" ? null : Number(within12hCap),
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      toast.success(t("stockLocations.deliverySlots.settingsSaved"));
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveTemplate = useMutation({
    mutationFn: async () =>
      fetchQuery(`/vendor/delivery-slots/locations/${locationId}/templates`, {
        method: "POST",
        body: {
          weekday: Number(weekday),
          start_time: startTime,
          end_time: endTime,
          cutoff_minutes: Number(cutoffMinutes || 0),
          capacity: Number(capacity || 0),
          type: slotType,
          is_active: true,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      toast.success(t("stockLocations.deliverySlots.templateSaved"));
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteTemplate = useMutation({
    mutationFn: async (templateId: string) =>
      fetchQuery(
        `/vendor/delivery-slots/locations/${locationId}/templates/${templateId}`,
        { method: "DELETE" }
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveOverride = useMutation({
    mutationFn: async () =>
      fetchQuery(`/vendor/delivery-slots/locations/${locationId}/overrides`, {
        method: "POST",
        body: {
          date: overrideDate,
          is_closed: overrideClosed,
          capacity_override:
            !overrideClosed && overrideCapacity.trim() !== ""
              ? Number(overrideCapacity)
              : null,
        },
      }),
    onSuccess: () => {
      setOverrideDate("");
      setOverrideCapacity("");
      queryClient.invalidateQueries({ queryKey });
      toast.success(t("stockLocations.deliverySlots.overrideSaved"));
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteOverride = useMutation({
    mutationFn: async (overrideId: string) =>
      fetchQuery(
        `/vendor/delivery-slots/locations/${locationId}/overrides/${overrideId}`,
        { method: "DELETE" }
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isPending) {
    return (
      <Container className="px-6 py-4">
        <Text size="small" className="text-ui-fg-subtle">
          {t("labels.loading")}
        </Text>
      </Container>
    );
  }

  const today = data?.today_capacity;
  const templates = data?.templates ?? [];
  const overrides = data?.overrides ?? [];

  return (
    <div className="flex flex-col gap-y-3" data-testid="location-delivery-slots-section">
      {/* Today's capacity */}
      <Container className="divide-y p-0">
        <div className="flex items-center justify-between px-6 py-4">
          <div className="flex flex-col gap-y-1">
            <Heading level="h2">{t("stockLocations.deliverySlots.todayHeader")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {today?.date} ({data?.timezone})
            </Text>
          </div>
          {today?.is_closed && (
            <Badge color="red">{t("stockLocations.deliverySlots.closed")}</Badge>
          )}
        </div>

        {today?.is_closed || !today?.slots.length ? (
          <div className="px-6 py-4">
            <Text size="small" className="text-ui-fg-subtle">
              {t("stockLocations.deliverySlots.noTodaySlots")}
            </Text>
          </div>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.window")}</Table.HeaderCell>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.type")}</Table.HeaderCell>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.booked")}</Table.HeaderCell>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.held")}</Table.HeaderCell>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.remaining")}</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {today.slots.map((slot) => (
                <Table.Row key={slot.key}>
                  <Table.Cell>
                    {slot.start_time} – {slot.end_time}
                  </Table.Cell>
                  <Table.Cell>
                    <Badge color={slot.type === "express" ? "orange" : "grey"}>
                      {slot.type}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell>{slot.booked}</Table.Cell>
                  <Table.Cell>{slot.active_holds}</Table.Cell>
                  <Table.Cell>
                    {slot.remaining} / {slot.capacity}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}

        {today?.within_12h && (
          <div className="flex items-center justify-between px-6 py-3">
            <Text size="small" weight="plus">
              {t("stockLocations.deliverySlots.within12hPool")} ({today.within_12h.deadline_date})
            </Text>
            <Text size="small" className="text-ui-fg-subtle">
              {today.within_12h.booked} booked · {today.within_12h.active_holds} held ·{" "}
              {today.within_12h.remaining} / {today.within_12h.capacity} remaining
            </Text>
          </div>
        )}
      </Container>

      {/* Prep & within-12h settings */}
      <Container className="divide-y p-0">
        <div className="px-6 py-4">
          <Heading level="h2">{t("stockLocations.deliverySlots.settingsHeader")}</Heading>
        </div>
        <div className="grid grid-cols-1 items-end gap-4 px-6 py-4 sm:grid-cols-[1fr_1fr_auto]">
          <div className="flex flex-col gap-y-1.5">
            <Label size="small">{t("stockLocations.deliverySlots.prepMinutes")}</Label>
            <Input
              type="number"
              min={0}
              value={prepMinutes}
              onChange={(e) => setPrepMinutes(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-y-1.5">
            <Label size="small">
              {t("stockLocations.deliverySlots.within12hCapacity")}
            </Label>
            <Input
              type="number"
              min={0}
              placeholder="Disabled"
              value={within12hCap}
              onChange={(e) => setWithin12hCap(e.target.value)}
            />
          </div>
          <Button
            type="button"
            size="small"
            isLoading={saveBranchSettings.isPending}
            onClick={() => saveBranchSettings.mutate()}
          >
            {t("actions.save")}
          </Button>
        </div>
      </Container>

      {/* Weekly templates */}
      <Container className="divide-y p-0">
        <div className="px-6 py-4">
          <Heading level="h2">{t("stockLocations.deliverySlots.templatesHeader")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("stockLocations.deliverySlots.templatesHint")}
          </Text>
        </div>

        <div className="grid grid-cols-2 items-end gap-3 px-6 py-4 sm:grid-cols-7">
          <div className="flex flex-col gap-y-1">
            <Label size="xsmall">{t("stockLocations.deliverySlots.weekday")}</Label>
            <Select value={weekday} onValueChange={setWeekday} size="small">
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {WEEKDAY_LABELS.map((label, idx) => (
                  <Select.Item key={label} value={String(idx)}>
                    {label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          <div className="flex flex-col gap-y-1">
            <Label size="xsmall">{t("stockLocations.deliverySlots.start")}</Label>
            <Input
              size="small"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              placeholder="09:00"
            />
          </div>
          <div className="flex flex-col gap-y-1">
            <Label size="xsmall">{t("stockLocations.deliverySlots.end")}</Label>
            <Input
              size="small"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              placeholder="12:00"
            />
          </div>
          <div className="flex flex-col gap-y-1">
            <Label size="xsmall">{t("stockLocations.deliverySlots.cutoff")}</Label>
            <Input
              size="small"
              type="number"
              min={0}
              value={cutoffMinutes}
              onChange={(e) => setCutoffMinutes(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-y-1">
            <Label size="xsmall">{t("stockLocations.deliverySlots.capacity")}</Label>
            <Input
              size="small"
              type="number"
              min={0}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-y-1">
            <Label size="xsmall">{t("stockLocations.deliverySlots.type")}</Label>
            <Select
              value={slotType}
              onValueChange={(v) => setSlotType(v as "standard" | "express")}
              size="small"
            >
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="standard">Standard</Select.Item>
                <Select.Item value="express">Express</Select.Item>
              </Select.Content>
            </Select>
          </div>
          <Button
            type="button"
            size="small"
            isLoading={saveTemplate.isPending}
            onClick={() => saveTemplate.mutate()}
          >
            {t("actions.save")}
          </Button>
        </div>

        {templates.length > 0 && (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.weekday")}</Table.HeaderCell>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.window")}</Table.HeaderCell>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.cutoff")}</Table.HeaderCell>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.capacity")}</Table.HeaderCell>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.type")}</Table.HeaderCell>
                <Table.HeaderCell />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {templates.map((tpl) => (
                <Table.Row key={tpl.id}>
                  <Table.Cell>{WEEKDAY_LABELS[tpl.weekday] ?? tpl.weekday}</Table.Cell>
                  <Table.Cell>
                    {tpl.start_time} – {tpl.end_time}
                  </Table.Cell>
                  <Table.Cell>{tpl.cutoff_minutes} min</Table.Cell>
                  <Table.Cell>{tpl.capacity}</Table.Cell>
                  <Table.Cell>{tpl.type}</Table.Cell>
                  <Table.Cell className="text-right">
                    <Button
                      type="button"
                      variant="transparent"
                      size="small"
                      onClick={() => deleteTemplate.mutate(tpl.id)}
                    >
                      {t("actions.delete")}
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </Container>

      {/* Date overrides & holidays */}
      <Container className="divide-y p-0">
        <div className="px-6 py-4">
          <Heading level="h2">{t("stockLocations.deliverySlots.overridesHeader")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("stockLocations.deliverySlots.overridesHint")}
          </Text>
        </div>

        <div className="grid grid-cols-1 items-end gap-3 px-6 py-4 sm:grid-cols-[1fr_auto_1fr_auto]">
          <div className="flex flex-col gap-y-1">
            <Label size="xsmall">{t("stockLocations.deliverySlots.date")}</Label>
            <Input
              size="small"
              type="date"
              value={overrideDate}
              onChange={(e) => setOverrideDate(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-x-2 pb-1.5">
            <Switch
              id="override-is-closed"
              checked={overrideClosed}
              onCheckedChange={setOverrideClosed}
            />
            <Label htmlFor="override-is-closed" size="xsmall">
              {t("stockLocations.deliverySlots.closed")}
            </Label>
          </div>
          <div className="flex flex-col gap-y-1">
            <Label size="xsmall">
              {t("stockLocations.deliverySlots.capacityOverride")}
            </Label>
            <Input
              size="small"
              type="number"
              min={0}
              disabled={overrideClosed}
              placeholder="Optional"
              value={overrideCapacity}
              onChange={(e) => setOverrideCapacity(e.target.value)}
            />
          </div>
          <Button
            type="button"
            size="small"
            disabled={!overrideDate}
            isLoading={saveOverride.isPending}
            onClick={() => saveOverride.mutate()}
          >
            {t("actions.save")}
          </Button>
        </div>

        {overrides.length > 0 && (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.date")}</Table.HeaderCell>
                <Table.HeaderCell>{t("stockLocations.deliverySlots.status")}</Table.HeaderCell>
                <Table.HeaderCell />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {overrides.map((ovr) => (
                <Table.Row key={ovr.id}>
                  <Table.Cell>{ovr.date}</Table.Cell>
                  <Table.Cell>
                    {ovr.is_closed
                      ? t("stockLocations.deliverySlots.closed")
                      : ovr.capacity_override !== null
                        ? `${t("stockLocations.deliverySlots.capacity")}: ${ovr.capacity_override}`
                        : "Custom"}
                  </Table.Cell>
                  <Table.Cell className="text-right">
                    <Button
                      type="button"
                      variant="transparent"
                      size="small"
                      onClick={() => deleteOverride.mutate(ovr.id)}
                    >
                      {t("actions.delete")}
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </Container>
    </div>
  );
};
