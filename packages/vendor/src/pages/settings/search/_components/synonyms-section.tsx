import { useEffect, useState } from "react"
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Switch,
  Table,
  Text,
  toast,
} from "@medusajs/ui"

import {
  useDeleteVendorSearchSynonym,
  useSeedPharmacySynonyms,
  useUpsertVendorSearchSynonym,
  useVendorSearchSynonyms,
} from "../_lib/use-vendor-search"

type SynonymsSectionProps = {
  prefillTerm?: string | null
  onPrefillConsumed?: () => void
}

const toSynonymKey = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60)

export const SynonymsSection = ({
  prefillTerm,
  onPrefillConsumed,
}: SynonymsSectionProps) => {
  const { data, isPending } = useVendorSearchSynonyms()
  const upsert = useUpsertVendorSearchSynonym()
  const remove = useDeleteVendorSearchSynonym()
  const seedPharmacy = useSeedPharmacySynonyms()

  const [synonymKey, setSynonymKey] = useState("")
  const [root, setRoot] = useState("")
  const [termsInput, setTermsInput] = useState("")
  const [isActive, setIsActive] = useState(true)

  useEffect(() => {
    if (!prefillTerm) return
    const key = toSynonymKey(prefillTerm)
    setSynonymKey(key ? `syn_${key}` : "")
    setRoot("")
    setTermsInput(`${prefillTerm}, `)
    setIsActive(true)
    onPrefillConsumed?.()
  }, [prefillTerm, onPrefillConsumed])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanKey = synonymKey.trim()
    const cleanRoot = root.trim() || null
    const terms = termsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)

    if (!cleanKey) {
      toast.error("Please enter a synonym key (letters, numbers, hyphens, underscores).")
      return
    }
    if (!cleanRoot && terms.length < 2) {
      toast.error("Multi-way synonyms require at least 2 comma-separated terms.")
      return
    }
    if (cleanRoot && terms.length < 1) {
      toast.error("Provide at least 1 replacement term for a one-way synonym.")
      return
    }

    try {
      await upsert.mutateAsync({
        synonym_key: cleanKey,
        root: cleanRoot,
        terms,
        is_active: isActive,
      })
      toast.success(`Saved synonym "${cleanKey}".`)
      setSynonymKey("")
      setRoot("")
      setTermsInput("")
      setIsActive(true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save synonym.")
    }
  }

  const handleSeed = async () => {
    try {
      const res = await seedPharmacy.mutateAsync()
      toast.success(
        res.seeded > 0
          ? `Added ${res.seeded} pharmacy synonym rules.`
          : "All default pharmacy synonyms are already configured."
      )
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to seed pharmacy synonyms."
      )
    }
  }

  const handleDelete = async (id: string, key: string) => {
    try {
      await remove.mutateAsync(id)
      toast.success(`Deleted synonym "${key}".`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete synonym.")
    }
  }

  const synonyms = data?.synonyms ?? []

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div>
          <Heading level="h2">Synonyms</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Map abbreviations and alternative shopper terms (e.g., tab ↔ tablet, face wash
            ↔ cleanser).
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          onClick={() => void handleSeed()}
          isLoading={seedPharmacy.isPending}
        >
          Seed pharmacy defaults
        </Button>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 px-6 py-4 md:grid-cols-12">
        <div className="flex flex-col gap-1.5 md:col-span-3">
          <Label htmlFor="syn-key" size="xsmall" weight="plus">
            Rule key
          </Label>
          <Input
            id="syn-key"
            size="small"
            placeholder="e.g. syn_face_wash"
            value={synonymKey}
            onChange={(e) => setSynonymKey(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-3">
          <Label htmlFor="syn-root" size="xsmall" weight="plus">
            Root term (optional, 1-way)
          </Label>
          <Input
            id="syn-root"
            size="small"
            placeholder="Leave blank for multi-way"
            value={root}
            onChange={(e) => setRoot(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-4">
          <Label htmlFor="syn-terms" size="xsmall" weight="plus">
            Terms (comma-separated)
          </Label>
          <Input
            id="syn-terms"
            size="small"
            placeholder="face wash, cleanser, facewash"
            value={termsInput}
            onChange={(e) => setTermsInput(e.target.value)}
          />
        </div>

        <div className="flex items-end justify-between gap-2 md:col-span-2">
          <div className="flex items-center gap-2 pb-1.5">
            <Switch
              id="syn-active"
              checked={isActive}
              onCheckedChange={(checked) => setIsActive(Boolean(checked))}
            />
            <Label htmlFor="syn-active" size="xsmall">
              Active
            </Label>
          </div>
          <Button size="small" type="submit" isLoading={upsert.isPending}>
            Save
          </Button>
        </div>
      </form>

      <div className="px-6 py-4">
        {isPending ? (
          <Text size="small" className="text-ui-fg-subtle">
            Loading synonyms…
          </Text>
        ) : synonyms.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">
            No synonyms configured yet. Add one above or click &quot;Seed pharmacy
            defaults&quot;.
          </Text>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Key</Table.HeaderCell>
                <Table.HeaderCell>Type</Table.HeaderCell>
                <Table.HeaderCell>Terms</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell className="text-right">Action</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {synonyms.map((syn) => (
                <Table.Row key={syn.id}>
                  <Table.Cell className="font-mono text-xs">{syn.synonym_key}</Table.Cell>
                  <Table.Cell>
                    <Badge size="2xsmall" color={syn.root ? "blue" : "purple"}>
                      {syn.root ? `1-way (${syn.root})` : "Multi-way"}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell>{syn.terms.join(", ")}</Table.Cell>
                  <Table.Cell>
                    <Badge size="2xsmall" color={syn.is_active ? "green" : "grey"}>
                      {syn.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell className="text-right">
                    <Button
                      size="small"
                      variant="transparent"
                      onClick={() => void handleDelete(syn.id, syn.synonym_key)}
                      disabled={remove.isPending}
                    >
                      Delete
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
