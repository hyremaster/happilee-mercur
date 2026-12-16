import { Plus } from "@medusajs/icons";
import { Button, Input, Label, Text, toast } from "@medusajs/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCreateProductCategory } from "@hooks/api/categories";

import { MAX_CATEGORY_NAME, newCategoryBody, type NewCategoryError } from "./new-category";

type AddCategoryProps = {
  /** Categories the navigation already shows, to refuse a duplicate name. */
  existing: { name: string }[];
  onCreated: (categoryId: string) => void;
};

/**
 * Creates a top-level category from the Navigation page, so a store doesn't
 * have to go to Categories first. It shows up here as soon as it's made.
 */
export const AddCategory = ({ existing, onCreated }: AddCategoryProps) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<NewCategoryError | null>(null);
  const create = useCreateProductCategory();
  const nameInput = useRef<HTMLInputElement>(null);

  // Focus the name as soon as the form opens.
  useEffect(() => {
    if (open) {
      nameInput.current?.focus();
    }
  }, [open]);

  const close = () => {
    setOpen(false);
    setName("");
    setError(null);
  };

  const submit = () => {
    const result = newCategoryBody(name, existing);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    create.mutate(result.body, {
      onSuccess: async ({ product_category }) => {
        await queryClient.invalidateQueries({ queryKey: ["vendor-navigation"] });
        toast.success(t("storefrontNav.addCategory.created", { name: result.body.name }));
        onCreated(product_category.id);
        close();
      },
      onError: (err) => {
        toast.error(err.message || t("storefrontNav.addCategory.failed"));
      },
    });
  };

  if (!open) {
    return (
      <Button
        size="small"
        variant="secondary"
        className="w-full"
        onClick={() => setOpen(true)}
        data-testid="nav-add-category"
      >
        <Plus />
        {t("storefrontNav.addCategory.button")}
      </Button>
    );
  }

  return (
    <form
      className="flex w-full flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      data-testid="nav-add-category-form"
    >
      <Label size="small" weight="plus" htmlFor={inputId}>
        {t("storefrontNav.addCategory.nameLabel")}
      </Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={inputId}
          size="small"
          className="min-w-[240px] flex-1"
          ref={nameInput}
          maxLength={MAX_CATEGORY_NAME}
          placeholder={t("storefrontNav.addCategory.namePlaceholder")}
          value={name}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        <Button size="small" type="submit" isLoading={create.isPending} disabled={create.isPending}>
          {t("storefrontNav.addCategory.create")}
        </Button>
        <Button size="small" type="button" variant="secondary" onClick={close} disabled={create.isPending}>
          {t("actions.cancel")}
        </Button>
      </div>
      {error ? (
        <Text size="xsmall" className="text-ui-fg-error">
          {t(`storefrontNav.addCategory.errors.${error}`, { max: MAX_CATEGORY_NAME })}
        </Text>
      ) : (
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("storefrontNav.addCategory.hint")}
        </Text>
      )}
    </form>
  );
};
