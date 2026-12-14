// Route: /settings/refill-reminders
import { StoreFeatureKey } from "@mercurjs/types"
import { Navigate } from "react-router-dom"

import { SingleColumnPage } from "@components/layout/pages"
import { useStoreFeatures } from "@hooks/api/store-features"

import { ChronicItemsSection } from "./_components/chronic-items-section"
import { OverviewSection } from "./_components/overview-section"
import { ReviewSection } from "./_components/review-section"
import { SettingsSection } from "./_components/settings-section"

const RefillRemindersPage = () => {
  const { isEnabled, isPending } = useStoreFeatures()

  if (!isPending && !isEnabled(StoreFeatureKey.REFILL_REMINDERS)) {
    return <Navigate to="/settings/store" replace />
  }

  return (
    <SingleColumnPage showMetadata={false} showJSON={false}>
      <OverviewSection />
      <ReviewSection />
      <SettingsSection />
      <ChronicItemsSection />
    </SingleColumnPage>
  )
}

export const Component = RefillRemindersPage
