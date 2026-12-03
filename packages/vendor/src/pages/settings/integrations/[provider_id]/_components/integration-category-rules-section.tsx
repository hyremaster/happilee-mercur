import { Container, Heading, Select, Table, Text, toast } from "@medusajs/ui"
import { IntegrationProviderDTO } from "@mercurjs/types"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { useProductCategories } from "@hooks/api/categories"
import {
  useDeleteIntegrationCategoryRule,
  useIntegrationCategoryRuleValues,
  useSetIntegrationCategoryRule,
} from "@hooks/api/integrations"

const NO_CATEGORY = "__no_category__"

type IntegrationCategoryRulesSectionProps = {
  provider: IntegrationProviderDTO
}

/** Maps each provider value (a category code, a manufacturer) to a store category. */
export const IntegrationCategoryRulesSection = ({
  provider,
}: IntegrationCategoryRulesSectionProps) => {
  const { t } = useTranslation()
  const [selectedField, setSelectedField] = useState<string>()

  const { fields, values, isError, error } = useIntegrationCategoryRuleValues(
    provider.id,
    selectedField
  )
  const { product_categories } = useProductCategories({ limit: 200 })
  const setRule = useSetIntegrationCategoryRule(provider.id)
  const deleteRule = useDeleteIntegrationCategoryRule(provider.id)

  if (isError) {
    throw error
  }

  const field = selectedField ?? fields?.[0]?.key
  if (!fields?.length || !field) {
    return null
  }

  const handleChange = async (
    row: { value: string; rule_id: string | null },
    categoryId: string
  ) => {
    const callbacks = {
      onSuccess: () => toast.success(t("integrations.detail.catalog.categoryRules.saved")),
      onError: (e: Error) => toast.error(e.message),
    }
    if (categoryId === NO_CATEGORY) {
      if (row.rule_id) {
        await deleteRule.mutateAsync(row.rule_id, callbacks)
      }
      return
    }
    await setRule.mutateAsync(
      { source_field: field, source_value: row.value, category_id: categoryId },
      callbacks
    )
  }

  return (
    <Container className="divide-y p-0" data-testid="integration-category-rules">
      <div className="flex flex-col gap-4 px-6 py-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-y-1">
          <Heading level="h2">{t("integrations.detail.catalog.categoryRules.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("integrations.detail.catalog.categoryRules.hint", { title: provider.title })}
          </Text>
        </div>
        <div className="w-full sm:w-64">
          <Select value={field} onValueChange={setSelectedField}>
            <Select.Trigger data-testid="integration-category-rules-field">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {fields.map((option) => (
                <Select.Item key={option.key} value={option.key}>
                  {option.label}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
      </div>

      {values?.length ? (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>{t("integrations.detail.catalog.categoryRules.value")}</Table.HeaderCell>
              <Table.HeaderCell>{t("integrations.detail.catalog.categoryRules.items")}</Table.HeaderCell>
              <Table.HeaderCell>{t("integrations.detail.catalog.categoryRules.category")}</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {values.map((row) => (
              <Table.Row key={row.value}>
                <Table.Cell>{row.value}</Table.Cell>
                <Table.Cell>{row.count.toLocaleString()}</Table.Cell>
                <Table.Cell>
                  <Select
                    value={row.category_id ?? NO_CATEGORY}
                    onValueChange={(next) => handleChange(row, next)}
                  >
                    <Select.Trigger data-testid={`integration-category-rule-${row.value}`}>
                      <Select.Value />
                    </Select.Trigger>
                    <Select.Content>
                      <Select.Item value={NO_CATEGORY}>
                        {t("integrations.detail.catalog.categoryRules.none")}
                      </Select.Item>
                      {(product_categories ?? []).map((category) => (
                        <Select.Item key={category.id} value={category.id}>
                          {category.name}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      ) : (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("integrations.detail.catalog.categoryRules.empty")}
          </Text>
        </div>
      )}
    </Container>
  )
}
