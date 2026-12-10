// Route: /settings/search
import { useState } from "react"
import { SingleColumnPage } from "@components/layout/pages"

import { AnalyticsSection } from "./_components/analytics-section"
import { OverridesSection } from "./_components/overrides-section"
import { SynonymsSection } from "./_components/synonyms-section"
import { TrendingSection } from "./_components/trending-section"

const SearchSettingsPage = () => {
  const [prefillSynonymTerm, setPrefillSynonymTerm] = useState<string | null>(null)

  return (
    <SingleColumnPage showMetadata={false} showJSON={false}>
      <AnalyticsSection
        onCreateSynonymFromQuery={(term) => setPrefillSynonymTerm(term)}
      />
      <SynonymsSection
        prefillTerm={prefillSynonymTerm}
        onPrefillConsumed={() => setPrefillSynonymTerm(null)}
      />
      <TrendingSection />
      <OverridesSection />
    </SingleColumnPage>
  )
}

export const Component = SearchSettingsPage
