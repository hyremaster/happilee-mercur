import { PencilSquare, Plus, Trash } from "@medusajs/icons";
import {
  Badge,
  Button,
  Container,
  Heading,
  IconButton,
  Input,
  Select,
  Switch,
  Table,
  Text,
  toast,
} from "@medusajs/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useMe } from "@hooks/api/members";
import { fetchQuery } from "@lib/client";
import { queryClient } from "@lib/query-client";
import {
  createDefaultAreaForMode,
  DeliveryAreaEditorFields,
  formatDeliveryAreaCoverage,
  isDeliveryAreaValid,
} from "@pages/onboard/_components/shared/location-fulfillment-fields";
import type {
  DeliveryAreaType,
  GeoJsonPolygon,
  LocationDeliveryArea,
} from "@pages/onboard/_components/types";
import { getStoreLocations } from "@/services/storeServices";

type NativeDeliveryAreaRow = {
  id: string;
  area_name: string;
  area_type: DeliveryAreaType | null;
  is_active: boolean;
  center_lat: number | null;
  center_lng: number | null;
  radius_km: number | null;
  polygon: GeoJsonPolygon | null;
  postal_codes: string[] | null;
  stock_location_id: string | null;
};

type Branch = { id: string; name: string };

type TestResult = {
  deliverable: boolean;
  location_id: string | null;
  location_name: string | null;
  reason?: string;
  matched_areas: Array<{
    id: string;
    area_name: string;
    area_type: string | null;
    stock_location_id: string | null;
  }>;
};

const NO_BRANCH = "__none__";
const areasKey = (sellerId: string) => ["store-delivery-areas", sellerId];

/**
 * Native delivery areas management in Settings → Locations & Shipping.
 * Vendors can create/edit Radius, Custom Polygon, Pincode list, or Nationwide
 * zones, map each to a branch, pause/resume zones, delete them, and test live
 * pincode coverage.
 */
export const DeliveryAreasSection = ({ branches }: { branches: Branch[] }) => {
  const { t } = useTranslation();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;

  const [editorMode, setEditorMode] = useState<"create" | "edit" | null>(null);
  const [editingAreaId, setEditingAreaId] = useState<string | null>(null);
  const [draft, setDraft] = useState<LocationDeliveryArea | null>(null);
  const [draftBranchId, setDraftBranchId] = useState<string>(NO_BRANCH);

  const [testPincode, setTestPincode] = useState("");
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const { data, isPending, isError, error } = useQuery({
    queryKey: areasKey(sellerId ?? ""),
    enabled: !!sellerId,
    queryFn: async () =>
      (await fetchQuery(`/vendor/store-onboarding/${sellerId}/delivery-areas`, {
        method: "GET",
      })) as { delivery_areas: NativeDeliveryAreaRow[] },
  });

  const { data: locationsData } = useQuery({
    queryKey: ["store-onboarding-locations", sellerId ?? ""],
    enabled: !!sellerId && editorMode !== null,
    queryFn: () => getStoreLocations(sellerId!),
  });

  const invalidateAreaCaches = () => {
    if (!sellerId) return;
    queryClient.invalidateQueries({ queryKey: areasKey(sellerId) });
    queryClient.invalidateQueries({
      queryKey: ["store-onboarding-locations", sellerId],
    });
  };

  const createArea = useMutation({
    mutationFn: ({
      area,
      branchId,
    }: {
      area: LocationDeliveryArea;
      branchId: string | null;
    }) =>
      fetchQuery(`/vendor/store-onboarding/${sellerId}/delivery-areas`, {
        method: "POST",
        body: {
          area_name: area.area_name,
          area_type: area.area_type,
          is_active: area.is_active !== false,
          center_lat: area.center_lat ?? null,
          center_lng: area.center_lng ?? null,
          radius_km: area.radius_km ?? null,
          polygon: area.polygon ?? null,
          postal_codes: area.postal_codes ?? null,
          stock_location_id: branchId,
        },
      }),
    onSuccess: () => {
      toast.success(
        t("stockLocations.deliveryAreas.added", "Delivery area added"),
      );
      setEditorMode(null);
      setEditingAreaId(null);
      setDraft(null);
      invalidateAreaCaches();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateArea = useMutation({
    mutationFn: ({
      areaId,
      body,
    }: {
      areaId: string;
      body: Record<string, unknown>;
    }) =>
      fetchQuery(
        `/vendor/store-onboarding/${sellerId}/delivery-areas/${encodeURIComponent(areaId)}`,
        { method: "POST", body },
      ),
    onSuccess: () => {
      toast.success(t("stockLocations.deliveryAreas.saved"));
      setEditorMode(null);
      setEditingAreaId(null);
      setDraft(null);
      invalidateAreaCaches();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeArea = useMutation({
    mutationFn: (areaId: string) =>
      fetchQuery(
        `/vendor/store-onboarding/${sellerId}/delivery-areas/${encodeURIComponent(areaId)}`,
        { method: "DELETE" },
      ),
    onSuccess: () => {
      toast.success(
        t("stockLocations.deliveryAreas.removed", "Delivery area removed"),
      );
      invalidateAreaCaches();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const testCoverage = useMutation({
    mutationFn: (postalCode: string) =>
      fetchQuery(`/vendor/store-onboarding/${sellerId}/delivery-areas-test`, {
        method: "POST",
        body: { postal_code: postalCode.trim() },
      }) as Promise<TestResult>,
    onSuccess: (res) => setTestResult(res),
    onError: (e: Error) => toast.error(e.message),
  });

  if (isError) {
    throw error;
  }

  const areas = data?.delivery_areas ?? [];
  const isMutating =
    createArea.isPending || updateArea.isPending || removeArea.isPending;

  const selectedBranchCoords = (() => {
    if (draftBranchId === NO_BRANCH) return null;
    const found = (locationsData?.locations ?? []).find(
      (l) => l.id === draftBranchId,
    );
    if (
      typeof found?.latitude === "number" &&
      typeof found?.longitude === "number"
    ) {
      return { lat: found.latitude, lng: found.longitude };
    }
    return null;
  })();

  const openCreate = () => {
    const firstBranch = branches[0];
    setDraftBranchId(firstBranch?.id ?? NO_BRANCH);
    setDraft(createDefaultAreaForMode("radius", firstBranch?.name ?? "", null));
    setEditingAreaId(null);
    setEditorMode("create");
  };

  const openEdit = (area: NativeDeliveryAreaRow) => {
    setDraftBranchId(area.stock_location_id ?? NO_BRANCH);
    setDraft({
      id: area.id,
      area_name: area.area_name,
      area_type: area.area_type ?? "radius",
      is_active: area.is_active !== false,
      center_lat: area.center_lat,
      center_lng: area.center_lng,
      radius_km: area.radius_km,
      polygon: area.polygon,
      postal_codes: area.postal_codes,
    });
    setEditingAreaId(area.id);
    setEditorMode("edit");
  };

  const handleSaveEditor = () => {
    if (!draft || !isDeliveryAreaValid(draft)) return;
    const branchId = draftBranchId === NO_BRANCH ? null : draftBranchId;
    if (editorMode === "create") {
      createArea.mutate({ area: draft, branchId });
    } else if (editorMode === "edit" && editingAreaId) {
      updateArea.mutate({
        areaId: editingAreaId,
        body: {
          area_name: draft.area_name,
          area_type: draft.area_type,
          is_active: draft.is_active !== false,
          center_lat: draft.center_lat ?? null,
          center_lng: draft.center_lng ?? null,
          radius_km: draft.radius_km ?? null,
          polygon: draft.polygon ?? null,
          postal_codes: draft.postal_codes ?? null,
          stock_location_id: branchId,
        },
      });
    }
  };

  return (
    <Container className="divide-y p-0" data-testid="delivery-areas-section">
      <div className="flex items-start justify-between gap-4 px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">{t("stockLocations.deliveryAreas.header")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("stockLocations.deliveryAreas.hint")}
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          className="shrink-0 whitespace-nowrap"
          disabled={!sellerId || editorMode !== null}
          onClick={openCreate}
        >
          <Plus />
          {t("stockLocations.deliveryAreas.add", "Add area")}
        </Button>
      </div>

      {editorMode !== null && draft && (
        <div className="flex flex-col gap-4 bg-ui-bg-subtle px-6 py-5">
          <div className="flex items-center justify-between">
            <Heading level="h3" className="text-sm font-semibold">
              {editorMode === "create"
                ? "New delivery area"
                : `Edit "${draft.area_name}"`}
            </Heading>
          </div>

          <div className="flex max-w-[320px] flex-col gap-y-1">
            <Text size="xsmall" weight="plus" className="text-ui-fg-subtle">
              {t("stockLocations.deliveryAreas.branch")}
            </Text>
            <Select
              value={draftBranchId}
              disabled={isMutating}
              onValueChange={(nextBranchId) => {
                setDraftBranchId(nextBranchId);
                if (
                  editorMode === "create" &&
                  draft.area_type === "radius" &&
                  nextBranchId !== NO_BRANCH
                ) {
                  const found = (locationsData?.locations ?? []).find(
                    (l) => l.id === nextBranchId,
                  );
                  if (
                    typeof found?.latitude === "number" &&
                    typeof found?.longitude === "number"
                  ) {
                    setDraft({
                      ...draft,
                      center_lat: Number(found.latitude.toFixed(6)),
                      center_lng: Number(found.longitude.toFixed(6)),
                    });
                  }
                }
              }}
            >
              <Select.Trigger data-testid="delivery-area-editor-branch">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value={NO_BRANCH}>
                  {t("stockLocations.deliveryAreas.noBranch")}
                </Select.Item>
                {branches.map((branch) => (
                  <Select.Item key={branch.id} value={branch.id}>
                    {branch.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>

          <DeliveryAreaEditorFields
            value={draft}
            defaultCenter={selectedBranchCoords}
            onChange={setDraft}
          />

          <div className="flex items-center justify-end gap-2">
            <Button
              size="small"
              variant="secondary"
              disabled={isMutating}
              onClick={() => {
                setEditorMode(null);
                setEditingAreaId(null);
                setDraft(null);
              }}
            >
              {t("actions.cancel")}
            </Button>
            <Button
              size="small"
              disabled={!isDeliveryAreaValid(draft) || isMutating}
              isLoading={createArea.isPending || updateArea.isPending}
              onClick={handleSaveEditor}
            >
              {editorMode === "create"
                ? t("actions.add", "Add")
                : t("actions.save")}
            </Button>
          </div>
        </div>
      )}

      {!isPending && !areas.length ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("stockLocations.deliveryAreas.empty")}
          </Text>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>
                  {t("stockLocations.deliveryAreas.header")}
                </Table.HeaderCell>
                <Table.HeaderCell>
                  {t("stockLocations.deliveryAreas.branch")}
                </Table.HeaderCell>
                <Table.HeaderCell className="w-[1%] whitespace-nowrap">
                  Active
                </Table.HeaderCell>
                <Table.HeaderCell className="w-[1%]" />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {areas.map((area) => (
                <Table.Row key={area.id}>
                  <Table.Cell className="py-2.5 align-middle">
                    <div className="flex flex-col gap-y-1">
                      <span className="font-medium leading-tight text-ui-fg-base">
                        {area.area_name}
                      </span>
                      <Badge
                        size="2xsmall"
                        color="grey"
                        className="w-fit whitespace-nowrap"
                      >
                        {formatDeliveryAreaCoverage({
                          id: area.id,
                          area_name: area.area_name,
                          area_type: area.area_type ?? "radius",
                          center_lat: area.center_lat,
                          center_lng: area.center_lng,
                          radius_km: area.radius_km,
                          polygon: area.polygon,
                          postal_codes: area.postal_codes,
                        })}
                      </Badge>
                    </div>
                  </Table.Cell>
                  <Table.Cell className="py-2.5 align-middle">
                    <Select
                      size="small"
                      value={area.stock_location_id ?? NO_BRANCH}
                      disabled={isMutating}
                      onValueChange={(next) =>
                        updateArea.mutate({
                          areaId: area.id,
                          body: {
                            stock_location_id: next === NO_BRANCH ? null : next,
                          },
                        })
                      }
                    >
                      <Select.Trigger
                        data-testid={`delivery-area-branch-${area.id}`}
                        className="w-[220px] max-w-full whitespace-nowrap [&>span]:truncate"
                      >
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Content>
                        <Select.Item value={NO_BRANCH}>
                          {t("stockLocations.deliveryAreas.noBranch")}
                        </Select.Item>
                        {branches.map((branch) => (
                          <Select.Item key={branch.id} value={branch.id}>
                            {branch.name}
                          </Select.Item>
                        ))}
                      </Select.Content>
                    </Select>
                  </Table.Cell>
                  <Table.Cell className="py-2.5 align-middle">
                    <Switch
                      checked={area.is_active !== false}
                      disabled={isMutating}
                      onCheckedChange={(checked) =>
                        updateArea.mutate({
                          areaId: area.id,
                          body: { is_active: checked },
                        })
                      }
                    />
                  </Table.Cell>
                  <Table.Cell className="py-2.5 text-right align-middle">
                    <div className="flex items-center justify-end gap-1">
                      <IconButton
                        size="small"
                        variant="transparent"
                        disabled={isMutating}
                        aria-label={`Edit ${area.area_name}`}
                        onClick={() => openEdit(area)}
                      >
                        <PencilSquare className="text-ui-fg-subtle" />
                      </IconButton>
                      <IconButton
                        size="small"
                        variant="transparent"
                        disabled={isMutating}
                        aria-label={`Remove ${area.area_name}`}
                        data-testid={`delivery-area-remove-${area.id}`}
                        onClick={() => removeArea.mutate(area.id)}
                      >
                        <Trash className="text-ui-fg-subtle" />
                      </IconButton>
                    </div>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </div>
      )}

      {sellerId && (
        <div className="flex flex-wrap items-center gap-3 bg-ui-bg-subtle/40 px-6 py-4">
          <Text size="xsmall" weight="plus" className="whitespace-nowrap text-ui-fg-subtle">
            Test pincode coverage
          </Text>
          <div className="flex items-center gap-2">
            <Input
              size="small"
              placeholder="e.g. 695101"
              value={testPincode}
              onChange={(e) => setTestPincode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && testPincode.trim()) {
                  testCoverage.mutate(testPincode);
                }
              }}
              className="w-36"
            />
            <Button
              size="small"
              variant="secondary"
              disabled={!testPincode.trim() || testCoverage.isPending}
              isLoading={testCoverage.isPending}
              onClick={() => testCoverage.mutate(testPincode)}
            >
              Test
            </Button>
          </div>
          {testResult && (
            <Badge
              size="small"
              color={testResult.deliverable ? "green" : "red"}
              className="whitespace-nowrap"
            >
              {testResult.deliverable
                ? `Deliverable${testResult.location_name ? ` · ${testResult.location_name}` : ""}${
                    testResult.matched_areas.length
                      ? ` (${testResult.matched_areas.map((m) => m.area_name).join(", ")})`
                      : ""
                  }`
                : testResult.reason || "Not serviceable"}
            </Badge>
          )}
        </div>
      )}
    </Container>
  );
};
