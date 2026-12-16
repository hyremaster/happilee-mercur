import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDownMini, ArrowUpMini, Plus, Trash } from "@medusajs/icons";
import { Button, IconButton, Input, Text, Textarea, toast } from "@medusajs/ui";
import { useFieldArray, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import * as zod from "zod";

import { Form } from "@components/common/form";
import { RouteDrawer, useRouteModal } from "@components/modals";
import { KeyboundForm } from "@components/utilities/keybound-form";
import { ExtendedAdminProduct } from "@custom-types/products";
import { useUpdateProduct } from "@hooks/api/products";
import { readProductSections } from "../_components/product-content-sections";

const SECTION_PRESETS = [
  "How to use",
  "Safety information",
  "Storage instructions",
  "Key ingredients",
  "Side effects",
] as const;

const ProductSectionItemSchema = zod.object({
  title: zod.string().trim().min(1, "Enter a section title"),
  content: zod.string().trim().min(1, "Enter content for this section"),
});

const ProductSectionsFormSchema = zod.object({
  sections: zod.array(ProductSectionItemSchema),
});

type ProductSectionsFormValues = zod.infer<typeof ProductSectionsFormSchema>;

export const ProductSectionsForm = ({
  product,
}: {
  product: ExtendedAdminProduct;
}) => {
  const { t } = useTranslation();
  const { handleSuccess } = useRouteModal();

  const initialSections = readProductSections(
    product.metadata as Record<string, unknown> | null | undefined,
  );

  const form = useForm<ProductSectionsFormValues>({
    defaultValues: {
      sections: initialSections,
    },
    resolver: zodResolver(ProductSectionsFormSchema),
  });

  const { fields, append, remove, swap } = useFieldArray({
    control: form.control,
    name: "sections",
  });

  const watchedSections = form.watch("sections");
  const existingTitles = new Set(
    watchedSections.map((s) => (s?.title ?? "").trim().toLowerCase()),
  );
  const availablePresets = SECTION_PRESETS.filter(
    (preset) => !existingTitles.has(preset.toLowerCase()),
  );

  const { mutateAsync, isPending } = useUpdateProduct(product.id);

  const handleSubmit = form.handleSubmit(async (values) => {
    const existingMeta =
      product.metadata && typeof product.metadata === "object"
        ? (product.metadata as Record<string, any>)
        : {};
    const existingPdp =
      existingMeta.pdp &&
      typeof existingMeta.pdp === "object" &&
      !Array.isArray(existingMeta.pdp)
        ? (existingMeta.pdp as Record<string, any>)
        : {};

    const cleaned = values.sections.map((s) => ({
      title: s.title.trim(),
      content: s.content.trim(),
    }));

    const nextPdp: Record<string, any> = {
      ...existingPdp,
      sections: cleaned,
    };
    // Keep legacy scalar keys in sync or clear them when managed via sections
    delete nextPdp.how_to_use;
    delete nextPdp.safety_info;

    await mutateAsync(
      {
        metadata: {
          ...existingMeta,
          pdp: nextPdp,
        },
      },
      {
        onSuccess: () => {
          toast.success("Product sections updated");
          handleSuccess(`/products/${product.id}`);
        },
        onError: (err) => {
          toast.error(err.message);
        },
      },
    );
  });

  return (
    <RouteDrawer.Form form={form}>
      <KeyboundForm
        onSubmit={handleSubmit}
        className="flex flex-1 flex-col overflow-hidden"
      >
        <RouteDrawer.Body className="flex flex-1 flex-col gap-y-5 overflow-y-auto">
          <div className="flex flex-col gap-y-2">
            <Text size="small" className="text-ui-fg-subtle">
              Add expandable sections shown on the product page (such as usage directions or safety notes).
            </Text>
            <div className="flex flex-wrap gap-1.5">
              {availablePresets.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  size="small"
                  variant="secondary"
                  onClick={() => append({ title: preset, content: "" })}
                >
                  <Plus />
                  {preset}
                </Button>
              ))}
              <Button
                type="button"
                size="small"
                variant="secondary"
                onClick={() => append({ title: "", content: "" })}
              >
                <Plus />
                Custom section
              </Button>
            </div>
          </div>

          {fields.length === 0 ? (
            <div className="border-ui-border-base bg-ui-bg-subtle rounded-lg border border-dashed p-6 text-center">
              <Text size="small" className="text-ui-fg-muted">
                Pick a preset above or click &ldquo;Custom section&rdquo; to add content.
              </Text>
            </div>
          ) : (
            <div className="flex flex-col gap-y-4">
              {fields.map((fieldItem, index) => (
                <div
                  key={fieldItem.id}
                  className="border-ui-border-base bg-ui-bg-subtle/40 flex flex-col gap-y-3 rounded-lg border p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Text size="xsmall" weight="plus" className="text-ui-fg-subtle uppercase tracking-wide">
                      Section {index + 1}
                    </Text>
                    <div className="flex items-center gap-1">
                      <IconButton
                        type="button"
                        size="small"
                        variant="transparent"
                        disabled={index === 0}
                        onClick={() => swap(index, index - 1)}
                        aria-label="Move section up"
                      >
                        <ArrowUpMini />
                      </IconButton>
                      <IconButton
                        type="button"
                        size="small"
                        variant="transparent"
                        disabled={index === fields.length - 1}
                        onClick={() => swap(index, index + 1)}
                        aria-label="Move section down"
                      >
                        <ArrowDownMini />
                      </IconButton>
                      <IconButton
                        type="button"
                        size="small"
                        variant="transparent"
                        onClick={() => remove(index)}
                        aria-label="Remove section"
                      >
                        <Trash className="text-ui-fg-error" />
                      </IconButton>
                    </div>
                  </div>

                  <Form.Field
                    control={form.control}
                    name={`sections.${index}.title`}
                    render={({ field }) => (
                      <Form.Item>
                        <Form.Label>Title</Form.Label>
                        <Form.Control>
                          <Input
                            {...field}
                            placeholder="e.g. How to use, Safety information"
                          />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )}
                  />

                  <Form.Field
                    control={form.control}
                    name={`sections.${index}.content`}
                    render={({ field }) => (
                      <Form.Item>
                        <Form.Label>Content</Form.Label>
                        <Form.Control>
                          <Textarea
                            {...field}
                            rows={4}
                            placeholder="Write clear instructions or details for customers..."
                          />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )}
                  />
                </div>
              ))}
            </div>
          )}
        </RouteDrawer.Body>

        <RouteDrawer.Footer>
          <div className="flex items-center justify-end gap-x-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary" type="button">
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>
            <Button size="small" type="submit" isLoading={isPending}>
              {t("actions.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  );
};
