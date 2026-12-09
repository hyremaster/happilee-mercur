// Route: /settings/navigation
import { SingleColumnPage } from "@components/layout/pages";

import { NavigationSection } from "./_components/navigation-section";

const NavigationPage = () => {
  return (
    <SingleColumnPage showMetadata={false} showJSON={false}>
      <NavigationSection />
    </SingleColumnPage>
  );
};

export const Component = NavigationPage;
