import { Alert, Button, Container, Heading, Input, Label, Select, Switch, Text, toast } from "@medusajs/ui";
import { IntegrationCapability } from "@mercurjs/types";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useIntegrations } from "@hooks/api/integrations";

import { fromTime, RefillConfig, toTime, useRefillConfig, useUpdateRefillConfig } from "../_lib/use-refill-reminders";

type NumberField =
  | "lead_days"
  | "consolidation_days"
  | "cooldown_days"
  | "min_cycle_days"
  | "max_cycle_days"
  | "lookback_days"
  | "daily_send_cap";

const NUMBER_FIELDS: NumberField[] = [
  "lead_days",
  "consolidation_days",
  "cooldown_days",
  "min_cycle_days",
  "max_cycle_days",
  "lookback_days",
  "daily_send_cap",
];

const NO_PROVIDER = "__none__";

type FormState = {
  is_enabled: boolean;
  dry_run: boolean;
  messaging_provider_id: string;
  template_name: string;
  numbers: Record<NumberField, string>;
  window_start: string;
  window_end: string;
};

const toForm = (config: RefillConfig): FormState => ({
  is_enabled: config.is_enabled,
  dry_run: config.dry_run,
  messaging_provider_id: config.messaging_provider_id ?? NO_PROVIDER,
  template_name: config.template_name ?? "",
  numbers: Object.fromEntries(NUMBER_FIELDS.map((f) => [f, String(config[f])])) as Record<NumberField, string>,
  window_start: toTime(config.send_window_start_min),
  window_end: toTime(config.send_window_end_min),
});

/** When reminders are calculated and how. Sending also needs a server switch (D-056). */
export const SettingsSection = () => {
  const { t } = useTranslation();
  const { data: config, isError, error } = useRefillConfig();
  const update = useUpdateRefillConfig();
  const { integrations = [] } = useIntegrations();
  const provider = integrations.find(
    (entry) => entry.connection && entry.provider.capabilities.includes(IntegrationCapability.CATALOG)
  )?.provider;
  const messagingProviders = integrations
    .filter((entry) => entry.connection && entry.provider.capabilities.includes(IntegrationCapability.MESSAGING))
    .map((entry) => entry.provider);
  const [form, setForm] = useState<FormState | null>(null);

  useEffect(() => {
    if (config) {
      setForm(toForm(config));
    }
  }, [config]);

  if (isError) {
    throw error;
  }
  if (!form || !config) {
    return null;
  }

  const save = () => {
    const numbers = Object.fromEntries(NUMBER_FIELDS.map((f) => [f, Number(form.numbers[f])]));
    if (Object.values(numbers).some((n) => !Number.isInteger(n))) {
      toast.error(t("refillReminders.settings.wholeNumbers"));
      return;
    }
    update.mutate(
      {
        ...numbers,
        is_enabled: form.is_enabled,
        dry_run: form.dry_run,
        send_window_start_min: fromTime(form.window_start),
        send_window_end_min: fromTime(form.window_end),
        messaging_provider_id: form.messaging_provider_id === NO_PROVIDER ? null : form.messaging_provider_id,
        template_name: form.template_name.trim() || null,
        ...(config.provider_id || !provider ? {} : { provider_id: provider.id }),
      },
      {
        onSuccess: () => toast.success(t("refillReminders.settings.saved")),
        onError: (e: Error) => toast.error(e.message),
      }
    );
  };

  const toggle = (key: "is_enabled" | "dry_run", label: string, hint: string) => (
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col">
        <Label htmlFor={`refill-${key}`} size="small" weight="plus">
          {label}
        </Label>
        <Text size="small" className="text-ui-fg-subtle">
          {hint}
        </Text>
      </div>
      <Switch
        id={`refill-${key}`}
        checked={form[key]}
        onCheckedChange={(v) => setForm({ ...form, [key]: v })}
      />
    </div>
  );

  return (
    <Container className="divide-y p-0" data-testid="refill-settings-section">
      <div className="flex flex-col gap-y-1 px-6 py-4">
        <Heading level="h2">{t("refillReminders.settings.header")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t("refillReminders.settings.hint")}
        </Text>
      </div>
      {config.halted_reason && (
        <div className="px-6 py-4">
          <Alert variant="error" className="flex flex-col gap-y-2">
            <Text size="small" weight="plus">
              {t("refillReminders.settings.halted", { reason: config.halted_reason })}
            </Text>
            <div>
              <Button
                size="small"
                variant="secondary"
                isLoading={update.isPending}
                onClick={() =>
                  update.mutate(
                    { halted_reason: null },
                    {
                      onSuccess: () => toast.success(t("refillReminders.settings.resumed")),
                      onError: (e: Error) => toast.error(e.message),
                    }
                  )
                }
              >
                {t("refillReminders.settings.resume")}
              </Button>
            </div>
          </Alert>
        </div>
      )}
      <div className="flex flex-col gap-y-4 px-6 py-4">
        {toggle("is_enabled", t("refillReminders.settings.enabled"), t("refillReminders.settings.enabledHint"))}
        {toggle("dry_run", t("refillReminders.settings.dryRun"), t("refillReminders.settings.dryRunHint"))}
      </div>
      <div className="grid grid-cols-1 gap-4 px-6 py-4 md:grid-cols-2">
        <div className="flex flex-col gap-y-1">
          <Label size="small">{t("refillReminders.settings.fields.messaging_provider")}</Label>
          <Select
            size="small"
            value={form.messaging_provider_id}
            onValueChange={(v) => setForm({ ...form, messaging_provider_id: v })}
          >
            <Select.Trigger data-testid="refill-messaging-provider">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={NO_PROVIDER}>{t("refillReminders.settings.noMessaging")}</Select.Item>
              {messagingProviders.map((p) => (
                <Select.Item key={p.id} value={p.id}>
                  {p.title}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
          {!messagingProviders.length && (
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("refillReminders.settings.connectMessaging")}
            </Text>
          )}
        </div>
        <div className="flex flex-col gap-y-1">
          <Label htmlFor="refill-template" size="small">
            {t("refillReminders.settings.fields.template")}
          </Label>
          <Input
            id="refill-template"
            size="small"
            value={form.template_name}
            onChange={(e) => setForm({ ...form, template_name: e.target.value })}
          />
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("refillReminders.settings.templateHint")}
          </Text>
        </div>
        {NUMBER_FIELDS.map((field) => (
          <div key={field} className="flex flex-col gap-y-1">
            <Label htmlFor={`refill-${field}`} size="small">
              {t(`refillReminders.settings.fields.${field}`)}
            </Label>
            <Input
              id={`refill-${field}`}
              size="small"
              inputMode="numeric"
              value={form.numbers[field]}
              onChange={(e) => setForm({ ...form, numbers: { ...form.numbers, [field]: e.target.value } })}
            />
          </div>
        ))}
        <div className="flex flex-col gap-y-1">
          <Label htmlFor="refill-window-start" size="small">
            {t("refillReminders.settings.fields.window_start")}
          </Label>
          <Input
            id="refill-window-start"
            size="small"
            type="time"
            value={form.window_start}
            onChange={(e) => setForm({ ...form, window_start: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-y-1">
          <Label htmlFor="refill-window-end" size="small">
            {t("refillReminders.settings.fields.window_end")}
          </Label>
          <Input
            id="refill-window-end"
            size="small"
            type="time"
            value={form.window_end}
            onChange={(e) => setForm({ ...form, window_end: e.target.value })}
          />
        </div>
      </div>
      <div className="flex justify-end gap-x-2 px-6 py-4">
        <Button size="small" variant="secondary" onClick={() => setForm(toForm(config))}>
          {t("actions.cancel")}
        </Button>
        <Button size="small" isLoading={update.isPending} onClick={save} data-testid="refill-settings-save">
          {t("actions.save")}
        </Button>
      </div>
    </Container>
  );
};
