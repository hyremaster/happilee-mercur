import { XMarkMini } from "@medusajs/icons"
import { Badge, Button, Container, Heading, Input, Label, Text, clx, toast, usePrompt } from "@medusajs/ui"
import { useEffect, useId, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"

import { addWord, synonymKeyFor } from "../_lib/search-logic"
import {
  useDeleteVendorSearchSynonym,
  useSeedPharmacySynonyms,
  useUpsertVendorSearchSynonym,
  useVendorSearchSynonyms,
  type VendorSearchSynonym,
} from "../_lib/use-vendor-search"

type Mode = "same" | "oneWay"

type SynonymsTabProps = {
  /** Words to start a new group with, e.g. a search that found nothing. */
  prefill: string[] | null
  onPrefillUsed: () => void
}

const isPharmacyDefault = (s: VendorSearchSynonym) => s.synonym_key.startsWith("pharma_")

/** Other words shoppers use, in plain sentences. Changes apply by themselves within minutes. */
export const SynonymsTab = ({ prefill, onPrefillUsed }: SynonymsTabProps) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const ids = { root: useId(), word: useId(), filter: useId() }
  const [mode, setMode] = useState<Mode>("same")
  const [root, setRoot] = useState("")
  const [words, setWords] = useState<string[]>([])
  const [typing, setTyping] = useState("")
  const [filter, setFilter] = useState("")

  const { data, isPending, isError, refetch } = useVendorSearchSynonyms()
  const upsert = useUpsertVendorSearchSynonym()
  const remove = useDeleteVendorSearchSynonym()
  const seed = useSeedPharmacySynonyms()

  useEffect(() => {
    if (!prefill) return
    setMode("same")
    setRoot("")
    setWords(prefill.reduce<string[]>((acc, w) => addWord(acc, w), []))
    onPrefillUsed()
  }, [prefill, onPrefillUsed])

  const sentence = (s: { root: string | null; terms: string[] }) =>
    s.root
      ? t("searchSettings.words.sentenceOneWay", { root: s.root, words: s.terms.join(", ") })
      : t("searchSettings.words.sentenceSame", { words: s.terms.join(" = ") })

  const pending = addWord(words, typing)
  const ready = mode === "oneWay" ? root.trim().length > 0 && pending.length > 0 : pending.length > 1
  const preview = !ready
    ? mode === "oneWay"
      ? t("searchSettings.words.needRoot")
      : t("searchSettings.words.needTwo")
    : mode === "oneWay"
      ? t("searchSettings.words.previewOneWay", { root: root.trim().toLowerCase(), words: pending.join(", ") })
      : t("searchSettings.words.previewSame", { words: pending.join(", ") })

  const addTyped = () => {
    setWords(addWord(words, typing))
    setTyping("")
  }

  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!ready) return
    const rootWord = mode === "oneWay" ? root.trim().toLowerCase() : null
    upsert.mutate(
      { synonym_key: synonymKeyFor(pending, rootWord), root: rootWord, terms: pending, is_active: true },
      {
        onSuccess: () => {
          toast.success(t("searchSettings.words.saved"))
          setWords([])
          setTyping("")
          setRoot("")
        },
        onError: (err: Error) => toast.error(err.message || t("searchSettings.words.saveFailed")),
      }
    )
  }

  const del = async (s: VendorSearchSynonym) => {
    const ok = await prompt({
      title: t("searchSettings.words.delete"),
      description: t("searchSettings.words.deleteWarning", { sentence: sentence(s) }),
      confirmText: t("searchSettings.words.delete"),
      cancelText: t("actions.cancel"),
      variant: "danger",
    })
    if (!ok) return
    remove.mutate(s.id, {
      onSuccess: () => toast.success(t("searchSettings.words.deleted")),
      onError: (err: Error) => toast.error(err.message || t("searchSettings.words.deleteFailed")),
    })
  }

  const addDefaults = () =>
    seed.mutate(undefined, {
      onSuccess: (res: { seeded: number }) =>
        toast.success(res.seeded > 0 ? t("searchSettings.words.seeded", { count: res.seeded }) : t("searchSettings.words.seedNothing")),
      onError: (err: Error) => toast.error(err.message || t("searchSettings.words.seedFailed")),
    })

  const all = data?.synonyms ?? []
  const f = filter.trim().toLowerCase()
  const shown = f ? all.filter((s) => [s.root ?? "", ...s.terms].some((w) => w.toLowerCase().includes(f))) : all

  return (
    <div className="flex flex-col gap-4" data-testid="search-synonyms">
      <Container className="px-4 py-4">
        <form className="flex flex-col gap-4" onSubmit={save}>
          <Heading level="h2">{t("searchSettings.words.title")}</Heading>
          <fieldset className="m-0 grid min-w-0 max-w-[640px] grid-cols-1 gap-2 border-0 p-0 sm:grid-cols-2">
            <legend className="sr-only">{t("searchSettings.words.title")}</legend>
            {(["same", "oneWay"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={clx(
                  "flex flex-col rounded-lg border px-3 py-2.5 text-left outline-none focus-visible:shadow-borders-focus",
                  mode === m ? "border-ui-border-interactive shadow-borders-interactive-with-active" : "border-ui-border-base hover:bg-ui-bg-base-hover"
                )}
                data-testid={`search-words-mode-${m}`}
              >
                <Text size="small" weight="plus">
                  {t(`searchSettings.words.${m}`)}
                </Text>
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {t(`searchSettings.words.${m}Hint`)}
                </Text>
              </button>
            ))}
          </fieldset>

          {mode === "oneWay" && (
            <div className="flex max-w-[320px] flex-col gap-1.5">
              <Label size="small" weight="plus" htmlFor={ids.root}>
                {t("searchSettings.words.root")}
              </Label>
              <Input id={ids.root} value={root} maxLength={100} onChange={(e) => setRoot(e.target.value)} placeholder={t("searchSettings.words.rootPlaceholder")} />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label size="small" weight="plus" htmlFor={ids.word}>
              {mode === "oneWay" ? t("searchSettings.words.wordsAlso") : t("searchSettings.words.wordsSame")}
            </Label>
            <div className="border-ui-border-base flex min-h-10 max-w-[640px] flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5">
              {words.map((w) => (
                <span key={w} className="bg-ui-bg-component txt-compact-small inline-flex items-center gap-0.5 rounded-full py-0.5 pl-2.5 pr-0.5">
                  {w}
                  <button
                    type="button"
                    onClick={() => setWords(words.filter((x) => x !== w))}
                    aria-label={t("searchSettings.words.remove", { word: w })}
                    className="text-ui-fg-muted hover:text-ui-fg-base flex size-5 items-center justify-center rounded-full outline-none focus-visible:shadow-borders-focus"
                  >
                    <XMarkMini />
                  </button>
                </span>
              ))}
              <input
                id={ids.word}
                value={typing}
                maxLength={100}
                onChange={(e) => setTyping(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault()
                    addTyped()
                  }
                }}
                placeholder={t("searchSettings.words.wordPlaceholder")}
                className="txt-compact-small min-w-[160px] flex-1 border-0 bg-transparent outline-none"
                data-testid="search-words-input"
              />
              <Button type="button" size="small" variant="secondary" onClick={addTyped} disabled={!typing.trim()}>
                {t("searchSettings.words.add")}
              </Button>
            </div>
            <Text size="xsmall" className="text-ui-fg-subtle" aria-live="polite">
              {preview}
            </Text>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="small" disabled={!ready} isLoading={upsert.isPending} data-testid="search-words-save">
              {t("searchSettings.words.save")}
            </Button>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("searchSettings.words.appliesSoon")}
            </Text>
          </div>
        </form>
      </Container>

      <Container className="divide-y p-0" data-testid="search-synonym-list">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Heading level="h2">
            {t("searchSettings.words.list")} · {all.length}
          </Heading>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={ids.filter}
              type="search"
              size="small"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t("searchSettings.words.filterPlaceholder")}
              aria-label={t("searchSettings.words.filter")}
            />
            <Button size="small" variant="secondary" onClick={addDefaults} isLoading={seed.isPending}>
              {t("searchSettings.words.seed")}
            </Button>
          </div>
        </div>
        {isError ? (
          <div className="flex items-center gap-2 px-4 py-3">
            <Text size="small" className="text-ui-fg-error">
              {t("searchSettings.loadFailed")}
            </Text>
            <Button size="small" variant="transparent" onClick={() => void refetch()}>
              {t("searchSettings.retry")}
            </Button>
          </div>
        ) : isPending ? (
          <Text size="small" className="text-ui-fg-subtle px-4 py-3">
            {t("searchSettings.loading")}
          </Text>
        ) : shown.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle px-4 py-3">
            {f ? t("searchSettings.words.noMatch", { filter }) : t("searchSettings.words.empty")}
          </Text>
        ) : (
          shown.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <Text size="small" weight="plus">
                  {sentence(s)}
                </Text>
                {isPharmacyDefault(s) && (
                  <Badge size="2xsmall" color="grey">
                    {t("searchSettings.words.pharmacy")}
                  </Badge>
                )}
              </span>
              <Button size="small" variant="transparent" className="text-ui-fg-error shrink-0" onClick={() => void del(s)} disabled={remove.isPending}>
                {t("searchSettings.words.delete")}
              </Button>
            </div>
          ))
        )}
      </Container>
    </div>
  )
}
