import {
  Badge,
  Button,
  Checkbox,
  Container,
  Heading,
  Input,
  Label,
  Switch,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui";
import { ChangeEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { IntegrationCapability } from "@mercurjs/types";

import { useIntegrations } from "@hooks/api/integrations";

import { chronicRowsFromCsv } from "../_lib/chronic-sheet";
import {
  RefillItem,
  useDeleteRefillItem,
  useImportRefillItems,
  useRefillItems,
  useUpdateRefillItem,
} from "../_lib/use-refill-items";

const PAGE_SIZE = 50;

/**
 * The store's chronic medicine list: only these items get refill reminders.
 * The pharmacist's sheet is read in the browser; only item codes are sent.
 */
export const ChronicItemsSection = () => {
  const { t } = useTranslation();
  const prompt = usePrompt();
  const fileInput = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [replace, setReplace] = useState(false);
  const [offset, setOffset] = useState(0);

  const { integrations = [] } = useIntegrations();
  const provider = integrations.find(
    (entry) => entry.connection && entry.provider.capabilities.includes(IntegrationCapability.CATALOG)
  )?.provider;

  const { data, isPending, isError, error } = useRefillItems({
    q: q || undefined,
    flagged: flaggedOnly ? "true" : undefined,
    offset,
    limit: PAGE_SIZE,
  });
  const importItems = useImportRefillItems();
  const updateItem = useUpdateRefillItem();
  const deleteItem = useDeleteRefillItem();

  if (isError) {
    throw error;
  }

  const items = data?.refill_items ?? [];
  const count = data?.count ?? 0;

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !provider) {
      return;
    }
    let sheet;
    try {
      sheet = chronicRowsFromCsv(await file.text());
    } catch {
      toast.error(t("refillReminders.items.import.noCodeColumn"));
      return;
    }
    if (!sheet.rows.length) {
      toast.error(t("refillReminders.items.import.none"));
      return;
    }
    const confirmed = await prompt({
      title: t("refillReminders.items.import.confirmTitle"),
      description: t(
        replace ? "refillReminders.items.import.confirmReplace" : "refillReminders.items.import.confirmMerge",
        { count: sheet.rows.length, provider: provider.title }
      ),
      confirmText: t("refillReminders.items.import.confirm"),
      cancelText: t("actions.cancel"),
    });
    if (!confirmed) {
      return;
    }
    importItems.mutate(
      { provider_id: provider.id, mode: replace ? "replace" : "merge", rows: sheet.rows },
      {
        onSuccess: (result) => {
          toast.success(t("refillReminders.items.import.done", result));
          if (result.unknown_items.length) {
            toast.warning(t("refillReminders.items.import.unknown", { count: result.unknown_items.length }));
          }
          setOffset(0);
        },
        onError: (e: Error) => toast.error(e.message),
      }
    );
  };

  const toggle = (item: RefillItem, change: { is_active?: boolean; allow_sensitive?: boolean }) =>
    updateItem.mutate({ id: item.id, ...change }, { onError: (e: Error) => toast.error(e.message) });

  const remove = async (item: RefillItem) => {
    const confirmed = await prompt({
      title: t("refillReminders.items.remove.title"),
      description: t("refillReminders.items.remove.description", { name: item.item_name }),
      confirmText: t("actions.remove"),
      cancelText: t("actions.cancel"),
    });
    if (confirmed) {
      deleteItem.mutate(item.id, { onError: (e: Error) => toast.error(e.message) });
    }
  };

  return (
    <Container className="divide-y p-0" data-testid="refill-chronic-items-section">
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">{t("refillReminders.items.header")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("refillReminders.items.hint")}
          </Text>
        </div>
        <div className="flex flex-col items-end gap-y-2">
          <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" onChange={onFile} />
          <Button
            size="small"
            variant="secondary"
            disabled={!provider}
            isLoading={importItems.isPending}
            onClick={() => fileInput.current?.click()}
            data-testid="refill-items-import"
          >
            {t("refillReminders.items.import.button")}
          </Button>
          <div className="flex items-center gap-x-2">
            <Checkbox id="refill-import-replace" checked={replace} onCheckedChange={(v) => setReplace(v === true)} />
            <Label htmlFor="refill-import-replace" size="xsmall" className="text-ui-fg-subtle">
              {t("refillReminders.items.import.replace")}
            </Label>
          </div>
        </div>
      </div>

      {!provider && (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("refillReminders.items.noIntegration")}
          </Text>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 px-6 py-3">
        <div className="w-full">
          <Input
            size="small"
            type="search"
            placeholder={t("refillReminders.items.search")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOffset(0);
            }}
            data-testid="refill-items-search"
          />
        </div>
        <div className="flex items-center gap-x-2">
          <Switch
            id="refill-flagged-only"
            checked={flaggedOnly}
            onCheckedChange={(v) => {
              setFlaggedOnly(v);
              setOffset(0);
            }}
          />
          <Label htmlFor="refill-flagged-only" size="small">
            {t("refillReminders.items.flaggedOnly")}
          </Label>
        </div>
      </div>

      {isPending ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("labels.loading")}
          </Text>
        </div>
      ) : !items.length ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {q || flaggedOnly ? t("refillReminders.items.noMatches") : t("refillReminders.items.empty")}
          </Text>
        </div>
      ) : (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>{t("refillReminders.items.columns.item")}</Table.HeaderCell>
              <Table.HeaderCell>{t("refillReminders.items.columns.code")}</Table.HeaderCell>
              <Table.HeaderCell>{t("refillReminders.items.columns.interval")}</Table.HeaderCell>
              <Table.HeaderCell>{t("refillReminders.items.columns.reminders")}</Table.HeaderCell>
              <Table.HeaderCell />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {items.map((item) => (
              <Table.Row key={item.id} data-testid={`refill-item-${item.item_external_id}`}>
                <Table.Cell>
                  <div className="flex flex-col gap-y-1 py-1">
                    <Text size="small" leading="compact">
                      {item.item_name}
                    </Text>
                    {item.flag && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge size="2xsmall" color={item.allow_sensitive ? "orange" : "red"}>
                          {t(`refillReminders.items.flag.${item.flag}`)}
                        </Badge>
                        <div className="flex items-center gap-x-1">
                          <Switch
                            size="small"
                            id={`allow-${item.id}`}
                            checked={item.allow_sensitive}
                            onCheckedChange={(v) => toggle(item, { allow_sensitive: v })}
                          />
                          <Label htmlFor={`allow-${item.id}`} size="xsmall" className="text-ui-fg-subtle">
                            {t("refillReminders.items.allowFlagged")}
                          </Label>
                        </div>
                      </div>
                    )}
                  </div>
                </Table.Cell>
                <Table.Cell>{item.item_external_id}</Table.Cell>
                <Table.Cell>
                  {item.default_cycle_days
                    ? t("refillReminders.items.days", { count: item.default_cycle_days })
                    : t("refillReminders.items.fromPurchases")}
                </Table.Cell>
                <Table.Cell>
                  <Switch
                    checked={item.is_active}
                    onCheckedChange={(v) => toggle(item, { is_active: v })}
                    aria-label={t("refillReminders.items.columns.reminders")}
                  />
                </Table.Cell>
                <Table.Cell className="text-right">
                  <Button size="small" variant="transparent" onClick={() => remove(item)}>
                    {t("actions.remove")}
                  </Button>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}

      {count > PAGE_SIZE && (
        <div className="flex items-center justify-between px-6 py-3">
          <Text size="small" className="text-ui-fg-subtle">
            {t("refillReminders.items.range", {
              from: offset + 1,
              to: Math.min(offset + PAGE_SIZE, count),
              count,
            })}
          </Text>
          <div className="flex gap-x-2">
            <Button size="small" variant="secondary" disabled={offset === 0} onClick={() => setOffset(offset - PAGE_SIZE)}>
              {t("general.prev")}
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={offset + PAGE_SIZE >= count}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              {t("general.next")}
            </Button>
          </div>
        </div>
      )}
    </Container>
  );
};
