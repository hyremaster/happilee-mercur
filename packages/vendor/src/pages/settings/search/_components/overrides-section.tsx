import { zodResolver } from "@hookform/resolvers/zod"
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Select,
  Switch,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as zod from "zod"

import { Form } from "@components/common/form"

import {
  splitList,
  useDeleteVendorSearchOverride,
  useUpsertVendorSearchOverride,
  useVendorSearchOverrides,
} from "../_lib/use-vendor-search"

const OverrideSchema = zod
  .object({
    name: zod
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-zA-Z0-9_-]+$/),
    query: zod.string().trim().min(1).max(120),
    match_type: zod.enum(["exact", "contains"]),
    pinned: zod.string(),
    hidden: zod.string(),
    is_active: zod.boolean(),
  })
  .refine((v) => splitList(v.pinned).length > 0 || splitList(v.hidden).length > 0, {
    path: ["pinned"],
    message: "needsProducts",
  })
  .refine((v) => !splitList(v.pinned).some((id) => splitList(v.hidden).includes(id)), {
    path: ["hidden"],
    message: "overlap",
  })
  .refine((v) => splitList(v.pinned).length <= 20, { path: ["pinned"], message: "tooManyPinned" })
  .refine((v) => splitList(v.hidden).length <= 50, { path: ["hidden"], message: "tooManyHidden" })

type OverrideValues = zod.infer<typeof OverrideSchema>

// Same default as the API: an exact query match.
const EMPTY: OverrideValues = {
  name: "",
  query: "",
  match_type: "exact",
  pinned: "",
  hidden: "",
  is_active: true,
}

const CUSTOM_ERRORS = new Set(["needsProducts", "overlap", "tooManyPinned", "tooManyHidden"])

export const OverridesSection = () => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const { data, isPending, isError, refetch } = useVendorSearchOverrides()
  const upsert = useUpsertVendorSearchOverride()
  const remove = useDeleteVendorSearchOverride()

  const form = useForm<OverrideValues>({
    defaultValues: EMPTY,
    resolver: zodResolver(OverrideSchema),
  })

  const handleSubmit = form.handleSubmit(async (values) => {
    try {
      await upsert.mutateAsync({
        name: values.name,
        query: values.query,
        match_type: values.match_type,
        pinned_product_ids: splitList(values.pinned),
        hidden_product_ids: splitList(values.hidden),
        is_active: values.is_active,
      })
      toast.success(t("searchSettings.overrides.saved", { name: values.name }))
      form.reset(EMPTY)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("searchSettings.overrides.saveFailed"))
    }
  })

  const handleDelete = async (id: string, name: string) => {
    const confirmed = await prompt({
      title: t("general.areYouSure"),
      description: t("searchSettings.overrides.deleteWarning", { name }),
      confirmText: t("actions.delete"),
      cancelText: t("actions.cancel"),
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync(id)
      toast.success(t("searchSettings.overrides.deleted", { name }))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("searchSettings.overrides.deleteFailed"))
    }
  }

  const customError = (field: "pinned" | "hidden") => {
    const msg = form.formState.errors[field]?.message
    return msg && CUSTOM_ERRORS.has(msg) ? t(`searchSettings.overrides.errors.${msg}`) : null
  }

  const overrides = data?.overrides ?? []

  return (
    <Container className="divide-y p-0" data-testid="search-overrides-section">
      <div className="px-6 py-4">
        <Heading level="h2">{t("searchSettings.overrides.title")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t("searchSettings.overrides.description")}
        </Text>
      </div>

      <Form {...form}>
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-4 px-6 py-4 md:grid-cols-12"
          data-testid="search-overrides-form"
        >
          <Form.Field
            control={form.control}
            name="name"
            render={({ field }) => (
              <Form.Item className="md:col-span-3">
                <Form.Label tooltip={t("searchSettings.overrides.nameHint")}>
                  {t("searchSettings.overrides.name")}
                </Form.Label>
                <Form.Control>
                  <Input
                    size="small"
                    placeholder="promo_sunscreen"
                    data-testid="search-overrides-name-input"
                    {...field}
                  />
                </Form.Control>
                <Form.ErrorMessage />
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="query"
            render={({ field }) => (
              <Form.Item className="md:col-span-4">
                <Form.Label>{t("searchSettings.overrides.query")}</Form.Label>
                <Form.Control>
                  <Input
                    size="small"
                    placeholder="sunscreen"
                    data-testid="search-overrides-query-input"
                    {...field}
                  />
                </Form.Control>
                <Form.ErrorMessage />
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="match_type"
            render={({ field: { onChange, value, ref, ...field } }) => (
              <Form.Item className="md:col-span-3">
                <Form.Label>{t("searchSettings.overrides.matchType")}</Form.Label>
                <Form.Control>
                  <Select {...field} value={value} onValueChange={onChange}>
                    <Select.Trigger ref={ref} data-testid="search-overrides-match-select">
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Item value="exact">
                        {t("searchSettings.overrides.matchExact")}
                      </Select.Item>
                      <Select.Item value="contains">
                        {t("searchSettings.overrides.matchContains")}
                      </Select.Item>
                    </Select.Content>
                  </Select>
                </Form.Control>
                <Form.ErrorMessage />
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="is_active"
            render={({ field: { value, onChange, ...field } }) => (
              <Form.Item className="flex flex-row items-end gap-2 pb-1.5 md:col-span-2">
                <Form.Control>
                  <Switch
                    checked={value}
                    onCheckedChange={(checked) => onChange(Boolean(checked))}
                    data-testid="search-overrides-active-switch"
                    {...field}
                  />
                </Form.Control>
                <Form.Label>{t("searchSettings.active")}</Form.Label>
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="pinned"
            render={({ field }) => (
              <Form.Item className="md:col-span-6">
                <Form.Label optional>{t("searchSettings.overrides.pinned")}</Form.Label>
                <Form.Control>
                  <Input
                    size="small"
                    placeholder="prod_123, prod_456"
                    data-testid="search-overrides-pinned-input"
                    {...field}
                  />
                </Form.Control>
                <Form.Hint>{t("searchSettings.overrides.pinnedHint")}</Form.Hint>
                {customError("pinned") ? (
                  <Text size="xsmall" className="text-ui-fg-error">
                    {customError("pinned")}
                  </Text>
                ) : (
                  <Form.ErrorMessage />
                )}
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="hidden"
            render={({ field }) => (
              <Form.Item className="md:col-span-6">
                <Form.Label optional>{t("searchSettings.overrides.hidden")}</Form.Label>
                <Form.Control>
                  <Input
                    size="small"
                    placeholder="prod_789"
                    data-testid="search-overrides-hidden-input"
                    {...field}
                  />
                </Form.Control>
                <Form.Hint>{t("searchSettings.overrides.hiddenHint")}</Form.Hint>
                {customError("hidden") ? (
                  <Text size="xsmall" className="text-ui-fg-error">
                    {customError("hidden")}
                  </Text>
                ) : (
                  <Form.ErrorMessage />
                )}
              </Form.Item>
            )}
          />
          <div className="flex justify-end md:col-span-12">
            <Button
              size="small"
              type="submit"
              isLoading={upsert.isPending}
              data-testid="search-overrides-save-button"
            >
              {t("actions.save")}
            </Button>
          </div>
        </form>
      </Form>

      <div className="px-6 py-4">
        {isError ? (
          <div className="flex items-center gap-2">
            <Text size="small" className="text-ui-fg-error">
              {t("searchSettings.loadFailed")}
            </Text>
            <Button size="small" variant="transparent" onClick={() => void refetch()}>
              {t("searchSettings.retry")}
            </Button>
          </div>
        ) : isPending ? (
          <Text size="small" className="text-ui-fg-subtle">
            {t("searchSettings.loading")}
          </Text>
        ) : overrides.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">
            {t("searchSettings.overrides.empty")}
          </Text>
        ) : (
          <Table data-testid="search-overrides-table">
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>{t("searchSettings.overrides.name")}</Table.HeaderCell>
                <Table.HeaderCell>{t("searchSettings.overrides.query")}</Table.HeaderCell>
                <Table.HeaderCell>{t("searchSettings.overrides.rules")}</Table.HeaderCell>
                <Table.HeaderCell>{t("searchSettings.status")}</Table.HeaderCell>
                <Table.HeaderCell className="text-right">{t("searchSettings.action")}</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {overrides.map((ov) => (
                <Table.Row key={ov.id} data-testid={`search-overrides-row-${ov.name}`}>
                  <Table.Cell className="font-mono text-xs">{ov.name}</Table.Cell>
                  <Table.Cell>
                    {ov.query}{" "}
                    <Badge size="2xsmall" color="grey">
                      {ov.match_type === "contains"
                        ? t("searchSettings.overrides.matchContains")
                        : t("searchSettings.overrides.matchExact")}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-wrap gap-1">
                      {ov.pinned_product_ids.length > 0 && (
                        <Badge size="2xsmall" color="green">
                          {t("searchSettings.overrides.pinnedCount", {
                            count: ov.pinned_product_ids.length,
                          })}
                        </Badge>
                      )}
                      {ov.hidden_product_ids.length > 0 && (
                        <Badge size="2xsmall" color="red">
                          {t("searchSettings.overrides.hiddenCount", {
                            count: ov.hidden_product_ids.length,
                          })}
                        </Badge>
                      )}
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <Badge size="2xsmall" color={ov.is_active ? "green" : "grey"}>
                      {ov.is_active ? t("searchSettings.active") : t("searchSettings.inactive")}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell className="text-right">
                    <Button
                      size="small"
                      variant="transparent"
                      onClick={() => void handleDelete(ov.id, ov.name)}
                      disabled={remove.isPending}
                      data-testid={`search-overrides-delete-${ov.name}`}
                    >
                      {t("actions.delete")}
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </div>
    </Container>
  )
}
