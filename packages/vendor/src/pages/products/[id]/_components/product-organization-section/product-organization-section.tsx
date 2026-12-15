import { useMemo } from "react";
import { PencilSquare } from "@medusajs/icons";
import { Badge, Container, Heading, Tooltip } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ActionMenu } from "@components/common/action-menu";
import { SectionRow } from "@components/common/section";
import { splitProductCategories } from "@pages/products/common/utils/product-categories";
import { useProductDetailContext } from "../../context";

export const ProductOrganizationSection = () => {
  const { product } = useProductDetailContext();
  const { t } = useTranslation();

  const { primaryCategory, secondaryCategories } = useMemo(
    () =>
      splitProductCategories(
        product.categories,
        product.metadata as Record<string, unknown> | null | undefined,
      ),
    [product.categories, product.metadata],
  );

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">{t("products.organization.header")}</Heading>
        <ActionMenu
          groups={[
            {
              actions: [
                {
                  label: t("actions.edit"),
                  to: "organization",
                  icon: <PencilSquare />,
                },
              ],
            },
          ]}
        />
      </div>

      <SectionRow
        title={t("fields.tags")}
        value={
          product.tags?.length
            ? product.tags.map((tag) => (
                <OrganizationTag
                  key={tag.id}
                  label={tag.value}
                  to={`/settings/product-tags/${tag.id}`}
                />
              ))
            : undefined
        }
      />
      <SectionRow
        title={t("fields.type")}
        value={
          product.type ? (
            <OrganizationTag
              label={product.type.value}
              to={`/settings/product-types/${product.type_id}`}
            />
          ) : undefined
        }
      />

      <SectionRow
        title={t("fields.collection")}
        value={
          product.collection ? (
            <OrganizationTag
              label={product.collection.title}
              to={`/collections/${product.collection.id}`}
            />
          ) : undefined
        }
      />

      <SectionRow
        title={t("products.fields.primaryCategory.label")}
        value={
          primaryCategory ? (
            <OrganizationTag
              key={primaryCategory.id}
              label={primaryCategory.name}
              to={`/categories/${primaryCategory.id}`}
            />
          ) : undefined
        }
      />

      <SectionRow
        title={t("products.fields.secondaryCategories.label", "Secondary Categories")}
        value={
          secondaryCategories.length
            ? secondaryCategories.map((cat) => (
                <OrganizationTag
                  key={cat.id}
                  label={cat.name}
                  to={`/categories/${cat.id}`}
                />
              ))
            : undefined
        }
      />
    </Container>
  );
};

const OrganizationTag = ({ label, to }: { label: string; to: string }) => {
  return (
    <Tooltip content={label}>
      <Badge size="2xsmall" className="block w-fit truncate" asChild>
        <Link to={to}>{label}</Link>
      </Badge>
    </Tooltip>
  );
};
