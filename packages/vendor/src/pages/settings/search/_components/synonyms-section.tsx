import { zodResolver } from "@hookform/resolvers/zod"
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Switch,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as zod from "zod"

import { Form } from "@components/common/form"

import {
  splitList,
  useDeleteVendorSearchSynonym,
  useSeedPharmacySynonyms,
  useUpsertVendorSearchSynonym,
  useVendorSearchSynonyms,
} from "../_lib/use-vendor-search"

type SynonymsSectionProps = {
  prefillTerm?: string | null
  onPrefillConsumed?: () => void
}

const SynonymSchema = zod
  .object({
    synonym_key: zod
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-zA-Z0-9_-]+$/),
    root: zod.string().trim().max(100),
    terms: zod.string().trim().min(1),
    is_active: zod.boolean(),
  })
  .refine((v) => Boolean(v.root) || splitList(v.terms).length >= 2, {
    path: ["terms"],
    message: "multiway",
  })

type SynonymValues = zod.infer<typeof SynonymSchema>

const EMPTY: SynonymValues = { synonym_key: "", root: "", terms: "", is_active: true }

const toSynonymKey = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60)

export const SynonymsSection = ({ prefillTerm, onPrefillConsumed }: SynonymsSectionProps) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const { data, isPending, isError, refetch } = useVendorSearchSynonyms()
  const upsert = useUpsertVendorSearchSynonym()
  const remove = useDeleteVendorSearchSynonym()
  const seedPharmacy = useSeedPharmacySynonyms()

  const form = useForm<SynonymValues>({
    defaultValues: EMPTY,
    resolver: zodResolver(SynonymSchema),
  })

  useEffect(() => {
    if (!prefillTerm) return
    const key = toSynonymKey(prefillTerm)
    form.reset({ ...EMPTY, synonym_key: key ? `syn_${key}` : "", terms: `${prefillTerm}, ` })
    form.setFocus("terms")
    onPrefillConsumed?.()
  }, [prefillTerm, onPrefillConsumed, form])

  const handleSubmit = form.handleSubmit(async (values) => {
    try {
      await upsert.mutateAsync({
        synonym_key: values.synonym_key,
        root: values.root || null,
        terms: splitList(values.terms),
        is_active: values.is_active,
      })
      toast.success(t("searchSettings.synonyms.saved", { key: values.synonym_key }))
      form.reset(EMPTY)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("searchSettings.synonyms.saveFailed"))
    }
  })

  const handleSeed = async () => {
    try {
      const res = await seedPharmacy.mutateAsync()
      toast.success(
        res.seeded > 0
          ? t("searchSettings.synonyms.seeded", { count: res.seeded })
          : t("searchSettings.synonyms.seedNothing")
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("searchSettings.synonyms.seedFailed"))
    }
  }

  const handleDelete = async (id: string, key: string) => {
    const confirmed = await prompt({
      title: t("general.areYouSure"),
      description: t("searchSettings.synonyms.deleteWarning", { key }),
      confirmText: t("actions.delete"),
      cancelText: t("actions.cancel"),
    })
    if (!confirmed) return
    try {
      await remove.mutateAsync(id)
      toast.success(t("searchSettings.synonyms.deleted", { key }))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("searchSettings.synonyms.deleteFailed"))
    }
  }

  const termsError = form.formState.errors.terms?.message === "multiway"
  const synonyms = data?.synonyms ?? []

  return (
    <Container className="divide-y p-0" data-testid="search-synonyms-section">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div>
          <Heading level="h2">{t("searchSettings.synonyms.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("searchSettings.synonyms.description")}
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          onClick={() => void handleSeed()}
          isLoading={seedPharmacy.isPending}
          data-testid="search-synonyms-seed-button"
        >
          {t("searchSettings.synonyms.seed")}
        </Button>
      </div>

      <Form {...form}>
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-4 px-6 py-4 md:grid-cols-12"
          data-testid="search-synonyms-form"
        >
          <Form.Field
            control={form.control}
            name="synonym_key"
            render={({ field }) => (
              <Form.Item className="md:col-span-3">
                <Form.Label tooltip={t("searchSettings.synonyms.keyHint")}>
                  {t("searchSettings.synonyms.key")}
                </Form.Label>
                <Form.Control>
                  <Input
                    size="small"
                    placeholder="syn_face_wash"
                    data-testid="search-synonyms-key-input"
                    {...field}
                  />
                </Form.Control>
                <Form.ErrorMessage />
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="root"
            render={({ field }) => (
              <Form.Item className="md:col-span-3">
                <Form.Label optional tooltip={t("searchSettings.synonyms.rootHint")}>
                  {t("searchSettings.synonyms.root")}
                </Form.Label>
                <Form.Control>
                  <Input size="small" data-testid="search-synonyms-root-input" {...field} />
                </Form.Control>
                <Form.ErrorMessage />
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="terms"
            render={({ field }) => (
              <Form.Item className="md:col-span-4">
                <Form.Label>{t("searchSettings.synonyms.terms")}</Form.Label>
                <Form.Control>
                  <Input
                    size="small"
                    placeholder="face wash, cleanser, facewash"
                    data-testid="search-synonyms-terms-input"
                    {...field}
                  />
                </Form.Control>
                {termsError ? (
                  <Text size="xsmall" className="text-ui-fg-error">
                    {t("searchSettings.synonyms.multiwayError")}
                  </Text>
                ) : (
                  <Form.ErrorMessage />
                )}
              </Form.Item>
            )}
          />
          <div className="flex items-end justify-between gap-2 md:col-span-2">
            <Form.Field
              control={form.control}
              name="is_active"
              render={({ field: { value, onChange, ...field } }) => (
                <Form.Item className="flex flex-row items-center gap-2 pb-1.5">
                  <Form.Control>
                    <Switch
                      checked={value}
                      onCheckedChange={(checked) => onChange(Boolean(checked))}
                      data-testid="search-synonyms-active-switch"
                      {...field}
                    />
                  </Form.Control>
                  <Form.Label>{t("searchSettings.active")}</Form.Label>
                </Form.Item>
              )}
            />
            <Button
              size="small"
              type="submit"
              isLoading={upsert.isPending}
              data-testid="search-synonyms-save-button"
            >
              {t("actions.save")}
            </Button>
          </div>
          <Text size="xsmall" className="text-ui-fg-subtle md:col-span-12">
            {t("searchSettings.synonyms.appliesAfterRebuild")}
          </Text>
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
        ) : synonyms.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">
            {t("searchSettings.synonyms.empty")}
          </Text>
        ) : (
          <Table data-testid="search-synonyms-table">
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>{t("searchSettings.synonyms.key")}</Table.HeaderCell>
                <Table.HeaderCell>{t("searchSettings.synonyms.type")}</Table.HeaderCell>
                <Table.HeaderCell>{t("searchSettings.synonyms.terms")}</Table.HeaderCell>
                <Table.HeaderCell>{t("searchSettings.status")}</Table.HeaderCell>
                <Table.HeaderCell className="text-right">{t("searchSettings.action")}</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {synonyms.map((syn) => (
                <Table.Row key={syn.id} data-testid={`search-synonyms-row-${syn.synonym_key}`}>
                  <Table.Cell className="font-mono text-xs">{syn.synonym_key}</Table.Cell>
                  <Table.Cell>
                    <Badge size="2xsmall" color={syn.root ? "blue" : "purple"}>
                      {syn.root
                        ? t("searchSettings.synonyms.oneWay", { root: syn.root })
                        : t("searchSettings.synonyms.multiWay")}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell>{syn.terms.join(", ")}</Table.Cell>
                  <Table.Cell>
                    <Badge size="2xsmall" color={syn.is_active ? "green" : "grey"}>
                      {syn.is_active ? t("searchSettings.active") : t("searchSettings.inactive")}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell className="text-right">
                    <Button
                      size="small"
                      variant="transparent"
                      onClick={() => void handleDelete(syn.id, syn.synonym_key)}
                      disabled={remove.isPending}
                      data-testid={`search-synonyms-delete-${syn.synonym_key}`}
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
