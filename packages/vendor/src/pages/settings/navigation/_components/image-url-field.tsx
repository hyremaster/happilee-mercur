import { Button, Input, Label, Text, toast } from "@medusajs/ui";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { uploadFilesQuery } from "@lib/client";

import { IMAGE_FORMATS, uploadImage } from "./image-upload";

type ImageUrlFieldProps = {
  label: string;
  value: string;
  onChange: (url: string) => void;
  testId: string;
};

/**
 * An image for the storefront navigation: upload a file (stored through
 * `/vendor/uploads`) or paste a URL, with a small preview and Remove.
 */
export const ImageUrlField = ({ label, value, onChange, testId }: ImageUrlFieldProps) => {
  const { t } = useTranslation();
  const inputId = useId();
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

  return (
    <div className="flex flex-col gap-1.5" data-testid={testId}>
      <Label size="small" weight="plus" htmlFor={inputId}>
        {label}
      </Label>
      <div className="flex items-center gap-2">
        <Input
          id={inputId}
          size="small"
          className="flex-1"
          placeholder="https://..."
          value={value}
          onChange={(e) => {
            setPreviewFailed(false);
            onChange(e.target.value);
          }}
        />
        <Button
          type="button"
          size="small"
          variant="secondary"
          isLoading={uploading}
          disabled={uploading}
          onClick={() => fileInput.current?.click()}
          data-testid={`${testId}-upload`}
        >
          {t("storefrontNav.image.upload")}
        </Button>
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
      </div>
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
              className="border-ui-border-base h-12 w-12 rounded-md border object-cover"
              onError={() => setPreviewFailed(true)}
            />
          )}
          <Button
            type="button"
            size="small"
            variant="transparent"
            onClick={() => {
              setPreviewFailed(false);
              onChange("");
            }}
            data-testid={`${testId}-remove`}
          >
            {t("storefrontNav.image.remove")}
          </Button>
        </div>
      ) : (
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("storefrontNav.image.hint")}
        </Text>
      )}
    </div>
  );
};
