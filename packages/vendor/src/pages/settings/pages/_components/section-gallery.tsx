import { StorefrontSectionType } from "@mercurjs/types";
import { XMark } from "@medusajs/icons";
import { Heading, IconButton, Text } from "@medusajs/ui";
import { Dialog as RadixDialog } from "radix-ui";
import { useTranslation } from "react-i18next";

import { SECTION_TYPES } from "./section-draft";
import { TYPE_ICON } from "./section-list";

type SectionGalleryProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pageLabel: string;
  onPick: (type: StorefrontSectionType) => void;
};

/** The kinds of section a page can hold, each with a line on what it shows. */
export const SectionGallery = ({ open, onOpenChange, pageLabel, onPick }: SectionGalleryProps) => {
  const { t } = useTranslation();

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bg-ui-bg-overlay fixed inset-0 z-50" />
        <RadixDialog.Content
          className="bg-ui-bg-base shadow-elevation-modal fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[calc(100%-32px)] max-w-[640px] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl p-5 outline-none"
          data-testid="page-section-gallery"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <RadixDialog.Title asChild>
                <Heading level="h2">{t("storefrontPages.gallery.title")}</Heading>
              </RadixDialog.Title>
              <RadixDialog.Description asChild>
                <Text size="small" className="text-ui-fg-subtle">
                  {t("storefrontPages.gallery.body", { page: pageLabel })}
                </Text>
              </RadixDialog.Description>
            </div>
            <RadixDialog.Close asChild>
              <IconButton variant="transparent" size="small" aria-label={t("actions.close")}>
                <XMark />
              </IconButton>
            </RadixDialog.Close>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SECTION_TYPES.map((type) => {
              const Icon = TYPE_ICON[type];
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => onPick(type)}
                  className="border-ui-border-base hover:bg-ui-bg-base-hover flex items-start gap-3 rounded-lg border p-3 text-left outline-none focus-visible:shadow-borders-focus"
                  data-testid={`page-gallery-${type}`}
                >
                  <span className="bg-ui-bg-component text-ui-fg-subtle flex size-10 shrink-0 items-center justify-center rounded-md">
                    <Icon />
                  </span>
                  <span className="flex flex-col">
                    <Text size="small" weight="plus">
                      {t(`storefrontPages.types.${type}`)}
                    </Text>
                    <Text size="xsmall" className="text-ui-fg-subtle">
                      {t(`storefrontPages.typeHelp.${type}`)}
                    </Text>
                  </span>
                </button>
              );
            })}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
};
