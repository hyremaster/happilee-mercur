import { Eye, SidebarRight } from "@medusajs/icons";
import { Button } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

type PreviewActionsProps = {
  panelOpen: boolean;
  onTogglePanel: () => void;
  onOpenFull: () => void;
  disabled?: boolean;
};

/** The page header's "Preview" toggle and "Full preview" button. */
export const PreviewActions = ({ panelOpen, onTogglePanel, onOpenFull, disabled }: PreviewActionsProps) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="small" variant="secondary" aria-pressed={panelOpen} onClick={onTogglePanel} disabled={disabled} data-testid="preview-toggle">
        <SidebarRight />
        {panelOpen ? t("storefrontPreview.hide") : t("storefrontPreview.show")}
      </Button>
      <Button size="small" variant="primary" onClick={onOpenFull} disabled={disabled} data-testid="preview-full">
        <Eye />
        {t("storefrontPreview.full")}
      </Button>
    </div>
  );
};
