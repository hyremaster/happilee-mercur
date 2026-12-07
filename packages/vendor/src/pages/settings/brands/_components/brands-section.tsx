import { BrandDTO } from "@mercurjs/types";
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Switch,
  Table,
  Text,
  Textarea,
  toast,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { fetchQuery } from "@lib/client";

type BrandListResponse = {
  brands: BrandDTO[];
  count: number;
};

type BrandDetailResponse = {
  brand: BrandDTO & { product_count: number };
};

type VendorProductRow = {
  id: string;
  title: string;
  handle: string;
  status: string;
};

type BrandFormState = {
  id?: string;
  name: string;
  handle: string;
  logo_url: string;
  description: string;
  rank: string;
  is_featured: boolean;
  is_active: boolean;
};

const emptyForm = (): BrandFormState => ({
  name: "",
  handle: "",
  logo_url: "",
  description: "",
  rank: "0",
  is_featured: false,
  is_active: true,
});

export const BrandsSection = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<BrandFormState>(emptyForm());
  const [assignBrand, setAssignBrand] = useState<BrandDTO | null>(null);
  const [productSearch, setProductSearch] = useState("");

  const { data, isPending } = useQuery<BrandListResponse>({
    queryKey: ["vendor-brands", search],
    queryFn: () =>
      fetchQuery("/vendor/brands", {
        method: "GET",
        query: {
          limit: 100,
          ...(search.trim() ? { q: search.trim() } : {}),
        },
      }),
  });

  const { data: brandDetail } = useQuery<BrandDetailResponse>({
    queryKey: ["vendor-brand-detail", assignBrand?.id],
    enabled: Boolean(assignBrand?.id),
    queryFn: () =>
      fetchQuery(`/vendor/brands/${assignBrand!.id}`, { method: "GET" }),
  });

  const { data: productsData, isPending: isProductsLoading } = useQuery<{
    products: VendorProductRow[];
  }>({
    queryKey: ["vendor-brand-product-search", productSearch],
    enabled: Boolean(assignBrand),
    queryFn: () =>
      fetchQuery("/vendor/products", {
        method: "GET",
        query: {
          limit: 30,
          fields: "id,title,handle,status",
          ...(productSearch.trim() ? { q: productSearch.trim() } : {}),
        },
      }),
  });

  const saveMutation = useMutation({
    mutationFn: async (state: BrandFormState) => {
      const payload: Record<string, unknown> = {
        name: state.name.trim(),
        logo_url: state.logo_url.trim() || null,
        description: state.description.trim() || null,
        rank: Math.max(0, Number(state.rank) || 0),
        is_featured: state.is_featured,
        is_active: state.is_active,
      };
      if (state.handle.trim()) {
        payload.handle = state.handle.trim().toLowerCase();
      }

      if (state.id) {
        return fetchQuery(`/vendor/brands/${state.id}`, {
          method: "POST",
          body: payload,
        });
      }
      return fetchQuery("/vendor/brands", {
        method: "POST",
        body: payload,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vendor-brands"] });
      toast.success(t("brands.saved"));
      setFormOpen(false);
      setForm(emptyForm());
    },
    onError: (err: Error) => {
      toast.error(err.message || t("brands.saveError"));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (brandId: string) =>
      fetchQuery(`/vendor/brands/${brandId}`, { method: "DELETE" }),
    onSuccess: (_res, brandId) => {
      queryClient.invalidateQueries({ queryKey: ["vendor-brands"] });
      if (assignBrand?.id === brandId) {
        setAssignBrand(null);
      }
      toast.success(t("brands.deleted"));
    },
    onError: (err: Error) => {
      toast.error(err.message || t("brands.deleteError"));
    },
  });

  const assignMutation = useMutation({
    mutationFn: ({
      brandId,
      add,
      remove,
    }: {
      brandId: string;
      add?: string[];
      remove?: string[];
    }) =>
      fetchQuery(`/vendor/brands/${brandId}/products`, {
        method: "POST",
        body: {
          ...(add?.length ? { add } : {}),
          ...(remove?.length ? { remove } : {}),
        },
      }),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({
        queryKey: ["vendor-brand-detail", vars.brandId],
      });
      toast.success(
        vars.add?.length ? t("brands.productAssigned") : t("brands.productRemoved"),
      );
    },
    onError: (err: Error) => {
      toast.error(err.message || t("brands.assignError"));
    },
  });

  const openCreate = () => {
    setForm(emptyForm());
    setFormOpen(true);
  };

  const openEdit = (brand: BrandDTO) => {
    setForm({
      id: brand.id,
      name: brand.name,
      handle: brand.handle,
      logo_url: brand.logo_url ?? "",
      description: brand.description ?? "",
      rank: String(brand.rank ?? 0),
      is_featured: brand.is_featured,
      is_active: brand.is_active,
    });
    setFormOpen(true);
  };

  const brands = data?.brands ?? [];

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="divide-y p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div>
            <Heading level="h1">{t("brands.domain")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("brands.subtitle")}
            </Text>
          </div>
          <div className="flex items-center gap-2">
            <Input
              size="small"
              placeholder={t("brands.searchPlaceholder")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button size="small" onClick={openCreate}>
              {t("brands.addBrand")}
            </Button>
          </div>
        </div>

        {formOpen && (
          <div className="bg-ui-bg-subtle flex flex-col gap-4 px-6 py-4">
            <div className="flex items-center justify-between">
              <Heading level="h2">
                {form.id ? t("brands.editBrand") : t("brands.createBrand")}
              </Heading>
              <Button
                size="small"
                variant="transparent"
                onClick={() => {
                  setFormOpen(false);
                  setForm(emptyForm());
                }}
              >
                {t("actions.cancel")}
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("brands.fields.name")}
                </Label>
                <Input
                  size="small"
                  value={form.name}
                  placeholder="Cetaphil"
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("brands.fields.handle")}
                </Label>
                <Input
                  size="small"
                  value={form.handle}
                  placeholder="cetaphil"
                  onChange={(e) => setForm({ ...form, handle: e.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("brands.fields.rank")}
                </Label>
                <Input
                  size="small"
                  type="number"
                  min={0}
                  value={form.rank}
                  onChange={(e) => setForm({ ...form, rank: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("brands.fields.logoUrl")}
                </Label>
                <Input
                  size="small"
                  value={form.logo_url}
                  placeholder="https://..."
                  onChange={(e) =>
                    setForm({ ...form, logo_url: e.target.value })
                  }
                />
              </div>
              <div className="flex items-end gap-6 pb-1">
                <div className="flex items-center gap-2">
                  <Switch
                    id="brand-featured"
                    checked={form.is_featured}
                    onCheckedChange={(v) => setForm({ ...form, is_featured: v })}
                  />
                  <Label htmlFor="brand-featured" size="small">
                    {t("brands.fields.featured")}
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id="brand-active"
                    checked={form.is_active}
                    onCheckedChange={(v) => setForm({ ...form, is_active: v })}
                  />
                  <Label htmlFor="brand-active" size="small">
                    {t("brands.fields.active")}
                  </Label>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label size="small" weight="plus">
                {t("brands.fields.description")}
              </Label>
              <Textarea
                rows={2}
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                size="small"
                variant="secondary"
                onClick={() => {
                  setFormOpen(false);
                  setForm(emptyForm());
                }}
              >
                {t("actions.cancel")}
              </Button>
              <Button
                size="small"
                isLoading={saveMutation.isPending}
                disabled={!form.name.trim()}
                onClick={() => saveMutation.mutate(form)}
              >
                {t("actions.save")}
              </Button>
            </div>
          </div>
        )}

        <div className="px-6 py-4">
          {isPending ? (
            <Text size="small" className="text-ui-fg-subtle">
              {t("general.loading")}
            </Text>
          ) : brands.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle">
              {t("brands.empty")}
            </Text>
          ) : (
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>{t("brands.fields.name")}</Table.HeaderCell>
                  <Table.HeaderCell>{t("brands.fields.handle")}</Table.HeaderCell>
                  <Table.HeaderCell>{t("brands.fields.rank")}</Table.HeaderCell>
                  <Table.HeaderCell>{t("fields.status")}</Table.HeaderCell>
                  <Table.HeaderCell className="text-right">
                    {t("general.actions")}
                  </Table.HeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {brands.map((brand) => (
                  <Table.Row key={brand.id}>
                    <Table.Cell>
                      <div className="flex items-center gap-2">
                        {brand.logo_url && (
                          <img
                            src={brand.logo_url}
                            alt={brand.name}
                            className="h-6 w-6 rounded border object-contain"
                          />
                        )}
                        <Text size="small" weight="plus">
                          {brand.name}
                        </Text>
                        {brand.is_featured && (
                          <Badge size="2xsmall" color="blue">
                            {t("brands.fields.featured")}
                          </Badge>
                        )}
                      </div>
                    </Table.Cell>
                    <Table.Cell>
                      <Text size="small" className="text-ui-fg-subtle">
                        {brand.handle}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>{brand.rank}</Table.Cell>
                    <Table.Cell>
                      <Badge
                        size="2xsmall"
                        color={brand.is_active ? "green" : "grey"}
                      >
                        {brand.is_active
                          ? t("brands.statusActive")
                          : t("brands.statusHidden")}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          size="small"
                          variant="secondary"
                          onClick={() => setAssignBrand(brand)}
                        >
                          {t("brands.assignProducts")}
                        </Button>
                        <Button
                          size="small"
                          variant="secondary"
                          onClick={() => openEdit(brand)}
                        >
                          {t("actions.edit")}
                        </Button>
                        <Button
                          size="small"
                          variant="danger"
                          isLoading={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(brand.id)}
                        >
                          {t("actions.delete")}
                        </Button>
                      </div>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          )}
        </div>
      </Container>

      {assignBrand && (
        <Container className="divide-y p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
            <div>
              <Heading level="h2">
                {t("brands.assignHeading", { name: assignBrand.name })}
              </Heading>
              <Text size="small" className="text-ui-fg-subtle">
                {t("brands.assignedCount", {
                  count: brandDetail?.brand?.product_count ?? 0,
                })}
              </Text>
            </div>
            <div className="flex items-center gap-2">
              <Input
                size="small"
                placeholder={t("brands.searchProductsPlaceholder")}
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
              />
              <Button
                size="small"
                variant="secondary"
                onClick={() => setAssignBrand(null)}
              >
                {t("actions.close")}
              </Button>
            </div>
          </div>

          <div className="px-6 py-4">
            {isProductsLoading ? (
              <Text size="small" className="text-ui-fg-subtle">
                {t("general.loading")}
              </Text>
            ) : (productsData?.products ?? []).length === 0 ? (
              <Text size="small" className="text-ui-fg-subtle">
                {t("brands.noProductsFound")}
              </Text>
            ) : (
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.HeaderCell>{t("fields.title")}</Table.HeaderCell>
                    <Table.HeaderCell>{t("fields.status")}</Table.HeaderCell>
                    <Table.HeaderCell className="text-right">
                      {t("general.actions")}
                    </Table.HeaderCell>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {(productsData?.products ?? []).map((prod) => (
                    <Table.Row key={prod.id}>
                      <Table.Cell>
                        <Text size="small" weight="plus">
                          {prod.title}
                        </Text>
                      </Table.Cell>
                      <Table.Cell>
                        <Badge size="2xsmall" color="grey">
                          {prod.status}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="small"
                            variant="secondary"
                            isLoading={assignMutation.isPending}
                            onClick={() =>
                              assignMutation.mutate({
                                brandId: assignBrand.id,
                                add: [prod.id],
                              })
                            }
                          >
                            {t("brands.assign")}
                          </Button>
                          <Button
                            size="small"
                            variant="transparent"
                            isLoading={assignMutation.isPending}
                            onClick={() =>
                              assignMutation.mutate({
                                brandId: assignBrand.id,
                                remove: [prod.id],
                              })
                            }
                          >
                            {t("actions.remove")}
                          </Button>
                        </div>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            )}
          </div>
        </Container>
      )}
    </div>
  );
};
