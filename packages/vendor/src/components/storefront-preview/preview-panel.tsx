import { ArrowsPointingOut, XMark } from "@medusajs/icons";
import { Button, Container, Heading, IconButton, Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

type PreviewPanelProps = {
  onExpand: () => void;
  onClose: () => void;
  note?: string;
  children: ReactNode;
};

/** The compact preview, docked beside the editor while the vendor wants it. */
export const PreviewPanel = ({ onExpand, onClose, note, children }: PreviewPanelProps) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2" data-testid="preview-panel">
      <Container className="overflow-hidden p-0">
        <div className="border-ui-border-base flex items-center justify-between gap-2 border-b px-3 py-2">
          <Heading level="h3">{t("storefrontPreview.panelTitle")}</Heading>
          <div className="flex items-center gap-1">
            <Button size="small" variant="secondary" onClick={onExpand}>
              <ArrowsPointingOut />
              {t("storefrontPreview.expand")}
            </Button>
            <IconButton size="small" variant="transparent" onClick={onClose} aria-label={t("storefrontPreview.hide")}>
              <XMark />
            </IconButton>
          </div>
        </div>
        {children}
      </Container>
      {note && (
        <Text size="xsmall" className="text-ui-fg-subtle px-1">
          {note}
        </Text>
      )}
    </div>
  );
};
