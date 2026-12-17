import { Button, Text } from "@medusajs/ui";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

/** Floating "unsaved changes" bar, plus a leave-page warning while it shows. */
export const SaveBar = ({
  dirty,
  saving,
  canSave = true,
  onSave,
  onDiscard,
  what,
}: {
  dirty: boolean;
  saving: boolean;
  canSave?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  what: string;
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!dirty) return null;
  return (
    <section
      aria-label={t("branches.save.label")}
      className="bg-ui-contrast-bg-base text-ui-contrast-fg-primary shadow-elevation-modal fixed bottom-5 left-1/2 z-20 flex max-w-[calc(100%-32px)] -translate-x-1/2 flex-wrap items-center gap-3 rounded-xl py-2 pl-4 pr-2"
      data-testid="branch-save-bar"
    >
      <Text size="small">{t("branches.save.text", { what })}</Text>
      <Button size="small" variant="secondary" onClick={onDiscard} disabled={saving}>
        {t("branches.save.discard")}
      </Button>
      <Button size="small" onClick={onSave} isLoading={saving} disabled={!canSave}>
        {t("actions.save")}
      </Button>
    </section>
  );
};
