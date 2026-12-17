import { Badge, Button, Heading, clx } from "@medusajs/ui";
import { Dialog as RadixDialog } from "radix-ui";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

export type PreviewDevice = "computer" | "phone";

type FullPreviewProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Edits not saved yet are shown, so say so. */
  unsaved: boolean;
  /** Page-specific controls for the toolbar. */
  controls?: ReactNode;
  children: (device: PreviewDevice) => ReactNode;
};

/**
 * The storefront at full size, on a computer or a phone, over the whole
 * window. Esc or "Close preview" returns to the editor.
 */
export const FullPreview = ({ open, onOpenChange, title, unsaved, controls, children }: FullPreviewProps) => {
  const { t } = useTranslation();
  const [device, setDevice] = useState<PreviewDevice>("computer");
  const devices: { value: PreviewDevice; label: string }[] = [
    { value: "computer", label: t("storefrontPreview.computer") },
    { value: "phone", label: t("storefrontPreview.phone") },
  ];

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Content
          className="bg-ui-bg-disabled fixed inset-0 z-50 flex flex-col outline-none"
          aria-describedby={undefined}
          data-testid="preview-full-dialog"
        >
          <div className="bg-ui-bg-base border-ui-border-base flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <RadixDialog.Title asChild>
                <Heading level="h2">{title}</Heading>
              </RadixDialog.Title>
              {unsaved && <Badge size="2xsmall" color="orange">{t("storefrontPreview.unsaved")}</Badge>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <fieldset className="bg-ui-bg-disabled m-0 grid min-w-0 grid-cols-2 gap-px rounded-md border-0 p-px">
                <legend className="sr-only">{t("storefrontPreview.device")}</legend>
                {devices.map((d) => (
                  <Button
                    key={d.value}
                    type="button"
                    size="small"
                    variant={device === d.value ? "secondary" : "transparent"}
                    aria-pressed={device === d.value}
                    onClick={() => setDevice(d.value)}
                    className={clx(device !== d.value && "text-ui-fg-muted hover:text-ui-fg-base")}
                    data-testid={`preview-device-${d.value}`}
                  >
                    {d.label}
                  </Button>
                ))}
              </fieldset>
              {controls}
              <RadixDialog.Close asChild>
                <Button size="small" variant="secondary" data-testid="preview-full-close">
                  {t("storefrontPreview.close")}
                </Button>
              </RadixDialog.Close>
            </div>
          </div>
          <div className="flex flex-1 justify-center overflow-auto p-6">
            <div
              className={clx(
                "bg-ui-bg-base h-fit w-full overflow-hidden shadow-elevation-modal",
                device === "computer" ? "max-w-[1200px] rounded-lg" : "max-w-[390px] rounded-[28px]"
              )}
            >
              {children(device)}
            </div>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
};
