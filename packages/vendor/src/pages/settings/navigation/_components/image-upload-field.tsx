import { Button, Label, Text, toast } from "@medusajs/ui";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { uploadFilesQuery } from "@lib/client";

import { IMAGE_FORMATS, uploadImage } from "./image-upload";

type ImageUploadFieldProps = {
  label: string;
  /** The stored image URL, or "" for none. */
  value: string;
  onChange: (url: string) => void;
  testId: string;
};

/**
 * An image for the storefront navigation, set by uploading a file (stored
 * through `/vendor/uploads`). Shows the current image with Replace and Remove.
 */
export const ImageUploadField = ({ label, value, onChange, testId }: ImageUploadFieldProps) => {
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

  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <Label size="small" weight="plus">
        {label}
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
          {previewFailed ? (
            <Text size="xsmall" className="text-ui-fg-error">
              {t("storefrontNav.image.previewFailed")}
            </Text>
          ) : (
            <img
              src={url}
              alt={t("storefrontNav.image.previewAlt", { label })}
              className="border-ui-border-base h-16 w-16 rounded-md border object-cover"
              onError={() => setPreviewFailed(true)}
            />
          )}
          <div className="flex items-center gap-2">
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
        <div className="flex flex-col items-start gap-1">
          <Button
            type="button"
            size="small"
            variant="secondary"
            isLoading={uploading}
            disabled={uploading}
            onClick={pick}
            data-testid={`${testId}-upload`}
          >
            {t("storefrontNav.image.upload")}
          </Button>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("storefrontNav.image.hint")}
          </Text>
        </div>
      )}
    </div>
  );
};
