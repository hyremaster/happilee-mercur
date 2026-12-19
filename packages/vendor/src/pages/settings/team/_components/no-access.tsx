import { LockClosedSolid } from "@medusajs/icons";
import { Container, Heading, Text } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

/** Shown instead of a page the member's role doesn't allow. */
export const NoAccess = () => {
  const { t } = useTranslation();
  return (
    <Container className="flex flex-col items-center gap-y-2 px-6 py-16 text-center">
      <LockClosedSolid className="text-ui-fg-muted" />
      <Heading level="h2">{t("users.noAccess.title")}</Heading>
      <Text size="small" className="text-ui-fg-subtle">
        {t("users.noAccess.description")}
      </Text>
    </Container>
  );
};
