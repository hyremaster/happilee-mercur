import { Badge, Button, Container, Heading, Input, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

type LocationListHeaderProps = {
  totalCount?: number
  filteredCount?: number
  searchQuery?: string
  onSearchChange?: (value: string) => void
}

export const LocationListHeader = ({
  totalCount = 0,
  filteredCount,
  searchQuery = "",
  onSearchChange,
}: LocationListHeaderProps) => {
  const { t } = useTranslation()
  const showSearch = Boolean(onSearchChange) && totalCount >= 5
  const isFiltered =
    showSearch &&
    searchQuery.trim().length > 0 &&
    filteredCount !== undefined &&
    filteredCount !== totalCount

  return (
    <Container className="flex flex-col gap-y-4 px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Heading>{t("stockLocations.domain")}</Heading>
            {totalCount > 0 && (
              <Badge size="2xsmall" color="grey">
                {isFiltered
                  ? `${filteredCount} of ${totalCount}`
                  : `${totalCount}`}
              </Badge>
            )}
          </div>
          <Text className="text-ui-fg-subtle txt-small">
            {t("stockLocations.list.description")}
          </Text>
        </div>
        <div className="flex items-center gap-2">
          {showSearch && (
            <div className="w-60 sm:w-72">
              <Input
                type="search"
                size="small"
                placeholder="Search by branch, city, or pincode…"
                value={searchQuery}
                onChange={(e) => onSearchChange?.(e.target.value)}
                aria-label="Search locations"
              />
            </div>
          )}
          <Button size="small" className="shrink-0" variant="secondary" asChild>
            <Link to="create">{t("actions.create")}</Link>
          </Button>
        </div>
      </div>
    </Container>
  )
}
