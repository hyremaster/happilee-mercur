import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";

import { fetchQuery } from "@lib/client";
import { queryClient } from "@lib/query-client";

export const SINGLE_PURCHASE_MODES = ["off", "twice_then_once_daily", "once_daily_then_later"] as const;
export type SinglePurchaseMode = (typeof SINGLE_PURCHASE_MODES)[number];

export type RefillConfig = {
  id: string | null;
  provider_id: string | null;
  is_enabled: boolean;
  dry_run: boolean;
  consent_mode: "opt_out" | "opt_in";
  lead_days: number;
  consolidation_days: number;
  cooldown_days: number;
  lapse_after_days: number;
  max_unanswered: number;
  single_purchase_mode: SinglePurchaseMode;
  single_purchase_min_quantity: number;
  review_estimated: boolean;
  min_cycle_days: number;
  max_cycle_days: number;
  lookback_days: number;
  send_window_start_min: number;
  send_window_end_min: number;
  daily_send_cap: number;
  messaging_provider_id: string | null;
  template_name: string | null;
  estimated_template_name: string | null;
  template_language: string;
  halted_reason: string | null;
  /** WhatsApp numbers alerted when sending pauses itself. */
  alert_phones: string[];
};

export type RefillRun = {
  at: string;
  trigger: string;
  schedules: number;
  due: number;
  created: number;
  cancelled: number;
  converted: number;
  skipped?: string;
  skipped_by_reason: Record<string, number>;
};

export type RefillOverview = {
  is_enabled: boolean;
  dry_run: boolean;
  provider_id: string | null;
  chronic_items: number;
  active_chronic_items: number;
  schedules: number;
  due_within_7_days: number;
  reminders: Record<string, number>;
  last_run: RefillRun | null;
};

export type RefillReminder = {
  id: string;
  phone: string;
  greeting_name: string;
  location_name: string | null;
  location_external_id: string | null;
  due_on: string;
  status: string;
  cancel_reason: string | null;
  sent_at: string | null;
  provider_broadcast_id: string | null;
  items: { item_names: string[]; last_purchased_on: string; cycle_days: number; confidence: string; next_due_on: string }[];
};

export type RefillRemindersQuery = { status: string; q?: string; offset: number; limit: number };

const KEY = ["refill-reminders"];
const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });

export const useRefillOverview = () =>
  useQuery({
    queryKey: [...KEY, "overview"],
    queryFn: async () =>
      ((await fetchQuery("/vendor/refill-reminders/overview", { method: "GET" })) as { overview: RefillOverview })
        .overview,
  });

export const useRefillConfig = () =>
  useQuery({
    queryKey: [...KEY, "config"],
    queryFn: async () =>
      ((await fetchQuery("/vendor/refill-reminders/config", { method: "GET" })) as { config: RefillConfig }).config,
  });

export const useUpdateRefillConfig = () =>
  useMutation({
    mutationFn: async (body: Partial<Omit<RefillConfig, "id" | "halted_reason">> & { halted_reason?: null }) =>
      ((await fetchQuery("/vendor/refill-reminders/config", { method: "POST", body })) as { config: RefillConfig })
        .config,
    onSuccess: refresh,
  });

export const useRefillReminders = (query: RefillRemindersQuery) =>
  useQuery({
    queryKey: [...KEY, "dispatches", query],
    queryFn: async () =>
      (await fetchQuery("/vendor/refill-reminders/dispatches", { method: "GET", query })) as {
        refill_dispatches: RefillReminder[];
        count: number;
      },
    placeholderData: keepPreviousData,
  });

export const useCancelRefillReminder = () =>
  useMutation({
    mutationFn: async (id: string) =>
      fetchQuery(`/vendor/refill-reminders/dispatches/${id}/cancel`, { method: "POST" }),
    onSuccess: refresh,
  });

export const useApproveRefillReminder = () =>
  useMutation({
    mutationFn: async (id: string) =>
      fetchQuery(`/vendor/refill-reminders/dispatches/${id}/approve`, { method: "POST" }),
    onSuccess: refresh,
  });

export const useRestoreRefillReminder = () =>
  useMutation({
    mutationFn: async (id: string) =>
      fetchQuery(`/vendor/refill-reminders/dispatches/${id}/restore`, { method: "POST" }),
    onSuccess: refresh,
  });

export const useComputeRefillReminders = () =>
  useMutation({
    mutationFn: async () =>
      ((await fetchQuery("/vendor/refill-reminders/compute", { method: "POST" })) as { result: RefillRun }).result,
    onSuccess: refresh,
  });

/** Minutes after midnight <-> "HH:MM". */
export const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const fromTime = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
};
