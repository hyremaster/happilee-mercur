import { ArrowUpTray } from "@medusajs/icons";
import { Button, Label, Text, clx, toast } from "@medusajs/ui";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { uploadFilesQuery } from "@lib/client";

import { IMAGE_FORMATS, uploadImage } from "./image-upload";

type ImageUploadFieldProps = {
  label: string;
  /** The stored image URL, or "" for none. */
  value: string;
  onChange: (url: string) => void;
  /** Recommended size, e.g. "Square, 600 × 600 px". */
  sizeHint: string;
  /** The slot's shape, so the preview shows any cropping. */
  shape: "square" | "portrait" | "wide";
  /** Background behind the preview, e.g. the tile colour. */
  background?: string;
  optional?: boolean;
  testId: string;
};

/**
 * An image for the storefront navigation, set by uploading a file (stored
 * through `/vendor/uploads`). Shows the current image with Replace and Remove.
 */
export const ImageUploadField = ({
  label,
  value,
  onChange,
  sizeHint,
  shape,
  background,
  optional,
  testId,
}: ImageUploadFieldProps) => {
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    setUploading(true);
    const result = await uploadImage(file, uploadFilesQuery);
    setUploading(false);
    if ("url" in result) {
      setPreviewFailed(false);
      onChange(result.url);
      return;
    }
    toast.error(t(`storefrontNav.image.errors.${result.error}`));
  };

  const url = value.trim();
  const pick = () => fileInput.current?.click();
  const box = shape === "square" ? "h-24 w-24" : shape === "wide" ? "h-24 w-[240px]" : "h-24 w-[72px]";

  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <Label size="small" weight="plus">
        {label}
        {optional && <span className="text-ui-fg-muted font-normal"> {t("storefrontNav.optional")}</span>}
      </Label>
      <input
        ref={fileInput}
        type="file"
        accept={IMAGE_FORMATS.join(",")}
        className="hidden"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          // Picking the same file again must fire onChange again.
          e.target.value = "";
        }}
      />
      {url ? (
        <div className="flex items-center gap-3">
          <div
            className={clx(box, "border-ui-border-base flex items-center justify-center overflow-hidden rounded-lg border")}
            style={{ background: background || undefined }}
          >
            {previewFailed ? (
              <Text size="xsmall" className="text-ui-fg-error px-1 text-center">
                {t("storefrontNav.image.previewFailed")}
              </Text>
            ) : (
              <img
                src={url}
                alt={t("storefrontNav.image.previewAlt", { label })}
                className="h-full w-full object-cover"
                onError={() => setPreviewFailed(true)}
              />
            )}
          </div>
          <div className="flex flex-col items-start gap-1">
            <Button
              type="button"
              size="small"
              variant="secondary"
              isLoading={uploading}
              disabled={uploading}
              onClick={pick}
              data-testid={`${testId}-replace`}
            >
              {t("storefrontNav.image.replace")}
            </Button>
            <Button
              type="button"
              size="small"
              variant="transparent"
              disabled={uploading}
              onClick={() => {
                setPreviewFailed(false);
                onChange("");
              }}
              data-testid={`${testId}-remove`}
            >
              {t("storefrontNav.image.remove")}
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={pick}
          disabled={uploading}
          className="border-ui-border-strong bg-ui-bg-subtle hover:bg-ui-bg-subtle-hover text-ui-fg-subtle flex h-24 w-[208px] flex-col items-center justify-center gap-1 rounded-lg border border-dashed outline-none focus-visible:shadow-borders-focus disabled:opacity-60"
          data-testid={`${testId}-upload`}
        >
          <ArrowUpTray />
          <Text size="small" weight="plus" className="text-ui-fg-base">
            {uploading ? t("storefrontNav.image.uploading") : t("storefrontNav.image.upload")}
          </Text>
          <Text size="xsmall" className="leading-4">
            {t("storefrontNav.image.sizeHint", { size: sizeHint })}
          </Text>
        </button>
      )}
    </div>
  );
};
