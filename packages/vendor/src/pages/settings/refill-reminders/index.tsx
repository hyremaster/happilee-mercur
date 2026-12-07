// Route: /settings/refill-reminders
import { SingleColumnPage } from "@components/layout/pages"

import { ChronicItemsSection } from "./_components/chronic-items-section"
import { OverviewSection } from "./_components/overview-section"
import { ReviewSection } from "./_components/review-section"
import { SettingsSection } from "./_components/settings-section"

const RefillRemindersPage = () => {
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
