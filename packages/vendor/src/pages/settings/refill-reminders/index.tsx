// Route: /settings/refill-reminders
import { SingleColumnPage } from "@components/layout/pages"

import { ChronicItemsSection } from "./_components/chronic-items-section"

const RefillRemindersPage = () => {
  return (
    <SingleColumnPage showMetadata={false} showJSON={false}>
      <ChronicItemsSection />
    </SingleColumnPage>
  )
}

export const Component = RefillRemindersPage
