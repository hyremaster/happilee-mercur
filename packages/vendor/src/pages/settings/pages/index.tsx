// Route: /settings/pages
import { SingleColumnPage } from "@components/layout/pages";

import { PageSectionsManager } from "./_components/page-sections-manager";

const StorefrontPagesPage = () => {
  return (
    <SingleColumnPage showMetadata={false} showJSON={false}>
      <PageSectionsManager />
    </SingleColumnPage>
  );
};

export const Component = StorefrontPagesPage;
