import { PencilSquare, Plus } from "@medusajs/icons";
import { Button, Container, Heading, Text } from "@medusajs/ui";
import { Link } from "react-router-dom";

import { ActionMenu } from "@components/common/action-menu";
import { useProductDetailContext } from "../../context";

export type ProductContentSectionItem = {
  title: string;
  content: string;
};

export function readProductSections(
  metadata: Record<string, unknown> | null | undefined,
): ProductContentSectionItem[] {
  const meta =
    metadata && typeof metadata === "object"
      ? (metadata as Record<string, any>)
      : {};
  const pdp =
    meta.pdp && typeof meta.pdp === "object" && !Array.isArray(meta.pdp)
      ? (meta.pdp as Record<string, any>)
      : {};

  const rawList = Array.isArray(pdp.sections)
    ? pdp.sections
    : Array.isArray(meta.sections)
      ? meta.sections
      : null;

  if (rawList) {
    return rawList
      .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
      .map((item) => ({
        title: typeof item.title === "string" ? item.title.trim() : "",
        content: typeof item.content === "string" ? item.content.trim() : "",
      }))
      .filter((item) => item.title.length > 0 && item.content.length > 0);
  }

  // Fallback for legacy scalar keys if no sections array has been saved yet
  const legacy: ProductContentSectionItem[] = [];
  const howToUse =
    (typeof pdp.how_to_use === "string" && pdp.how_to_use.trim()) ||
    (typeof meta.how_to_use === "string" && meta.how_to_use.trim()) ||
    "";
  const safetyInfo =
    (typeof pdp.safety_info === "string" && pdp.safety_info.trim()) ||
    (typeof meta.safety_info === "string" && meta.safety_info.trim()) ||
    (typeof meta.safety_information === "string" && meta.safety_information.trim()) ||
    "";

  if (howToUse) legacy.push({ title: "How to use", content: howToUse });
  if (safetyInfo) legacy.push({ title: "Safety information", content: safetyInfo });
  return legacy;
}

export const ProductContentSections = () => {
  const { product } = useProductDetailContext();
  const sections = readProductSections(
    product.metadata as Record<string, unknown> | null | undefined,
  );

  return (
    <Container className="divide-y p-0" data-testid="product-content-sections">
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex flex-col">
          <Heading level="h2">Product sections</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Expandable storefront sections shown below Description (e.g. How to use, Safety information).
          </Text>
        </div>
        {sections.length > 0 ? (
          <ActionMenu
            groups={[
              {
                actions: [
                  {
                    label: "Edit sections",
                    to: "sections",
                    icon: <PencilSquare />,
                  },
                ],
              },
            ]}
          />
        ) : (
          <Button size="small" variant="secondary" asChild>
            <Link to="sections">
              <Plus />
              Add section
            </Link>
          </Button>
        )}
      </div>

      {sections.length === 0 ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-muted">
            No custom sections added yet. Only filled sections appear on your storefront.
          </Text>
        </div>
      ) : (
        <div className="divide-y">
          {sections.map((section, idx) => (
            <div key={`${section.title}-${idx}`} className="flex flex-col gap-y-1.5 px-6 py-4">
              <Text size="small" weight="plus" className="text-ui-fg-base">
                {section.title}
              </Text>
              <Text
                size="small"
                className="text-ui-fg-subtle whitespace-pre-line break-words"
              >
                {section.content}
              </Text>
            </div>
          ))}
        </div>
      )}
    </Container>
  );
};
