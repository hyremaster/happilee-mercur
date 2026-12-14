import { Plus, Trash } from "@medusajs/icons";
import {
  Button,
  Container,
  Heading,
  IconButton,
  Select,
  Table,
  Text,
  toast,
} from "@medusajs/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { useMe } from "@hooks/api/members";
import { fetchQuery } from "@lib/client";
import { queryClient } from "@lib/query-client";
import { useAreaSenseAreas } from "@pages/onboard/_components/use-area-sense-areas";

type DeliveryArea = {
  area_sense_id: string;
  area_name: string;
  stock_location_id: string | null;
};

type Branch = { id: string; name: string };

const NO_BRANCH = "__none__";
const areasKey = (sellerId: string) => ["store-delivery-areas", sellerId];

/**
 * The store's delivery areas, each with the branch that serves it. Vendors can
 * add Area Sense zones, assign or reassign their branch, and remove zones here
 * as well as inside each individual location.
 */
export const DeliveryAreasSection = ({ branches }: { branches: Branch[] }) => {
  const { t } = useTranslation();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;

  const [isAdding, setIsAdding] = useState(false);
  const [selectedNewAreaId, setSelectedNewAreaId] = useState("");
  const [selectedNewBranchId, setSelectedNewBranchId] = useState(NO_BRANCH);

  const { data, isPending, isError, error } = useQuery({
    queryKey: areasKey(sellerId ?? ""),
    enabled: !!sellerId,
    queryFn: async () =>
      (await fetchQuery(`/vendor/store-onboarding/${sellerId}/delivery-areas`, {
        method: "GET",
      })) as { delivery_areas: DeliveryArea[] },
  });

  const {
    areas: availableAreaSenseAreas,
    isLoading: isLoadingAreaSense,
  } = useAreaSenseAreas();

  const invalidateAreaCaches = () => {
    if (!sellerId) return;
    queryClient.invalidateQueries({ queryKey: areasKey(sellerId) });
    queryClient.invalidateQueries({
      queryKey: ["store-onboarding-locations", sellerId],
    });
  };

  const update = useMutation({
    mutationFn: ({
      areaSenseId,
      branchId,
      areaName,
    }: {
      areaSenseId: string;
      branchId: string | null;
      areaName?: string;
    }) =>
      fetchQuery(
        `/vendor/store-onboarding/${sellerId}/delivery-areas/${encodeURIComponent(areaSenseId)}`,
        {
          method: "POST",
          body: {
            stock_location_id: branchId,
            ...(areaName ? { area_name: areaName } : {}),
          },
        },
      ),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.areaName
          ? t("stockLocations.deliveryAreas.added", "Delivery area added")
          : t("stockLocations.deliveryAreas.saved"),
      );
      if (vars.areaName) {
        setSelectedNewAreaId("");
        setSelectedNewBranchId(NO_BRANCH);
        setIsAdding(false);
      }
      invalidateAreaCaches();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (areaSenseId: string) =>
      fetchQuery(
        `/vendor/store-onboarding/${sellerId}/delivery-areas/${encodeURIComponent(areaSenseId)}`,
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

  if (isError) {
    throw error;
  }

  const areas = data?.delivery_areas ?? [];

  const unaddedAreaSenseAreas = useMemo(() => {
    const savedIds = new Set(areas.map((a) => a.area_sense_id));
    return availableAreaSenseAreas.filter((a) => !savedIds.has(a.area_sense_id));
  }, [areas, availableAreaSenseAreas]);

  const handleAddArea = () => {
    const picked = unaddedAreaSenseAreas.find(
      (a) => a.area_sense_id === selectedNewAreaId,
    );
    if (!picked) return;
    update.mutate({
      areaSenseId: picked.area_sense_id,
      areaName: picked.area_name,
      branchId: selectedNewBranchId === NO_BRANCH ? null : selectedNewBranchId,
    });
  };

  const isMutating = update.isPending || remove.isPending;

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
          disabled={!sellerId || isAdding}
          onClick={() => setIsAdding(true)}
        >
          <Plus />
          {t("stockLocations.deliveryAreas.add", "Add area")}
        </Button>
      </div>

      {isAdding && (
        <div className="flex flex-wrap items-end gap-3 bg-ui-bg-subtle px-6 py-4">
          <div className="flex min-w-[220px] flex-1 flex-col gap-y-1">
            <Text size="xsmall" weight="plus" className="text-ui-fg-subtle">
              {t("stockLocations.deliveryAreas.areaLabel", "Area Sense zone")}
            </Text>
            <Select
              value={selectedNewAreaId}
              disabled={isLoadingAreaSense || isMutating}
              onValueChange={setSelectedNewAreaId}
            >
              <Select.Trigger data-testid="delivery-area-add-select">
                <Select.Value
                  placeholder={
                    isLoadingAreaSense
                      ? "Loading areas..."
                      : unaddedAreaSenseAreas.length === 0
                        ? "All Area Sense zones added"
                        : "Select Area Sense zone"
                  }
                />
              </Select.Trigger>
              <Select.Content>
                {unaddedAreaSenseAreas.map((area) => (
                  <Select.Item
                    key={area.area_sense_id}
                    value={area.area_sense_id}
                  >
                    {area.area_name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>

          <div className="flex min-w-[200px] flex-1 flex-col gap-y-1">
            <Text size="xsmall" weight="plus" className="text-ui-fg-subtle">
              {t("stockLocations.deliveryAreas.branch")}
            </Text>
            <Select
              value={selectedNewBranchId}
              disabled={isMutating}
              onValueChange={setSelectedNewBranchId}
            >
              <Select.Trigger data-testid="delivery-area-add-branch">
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

          <div className="flex items-center gap-2">
            <Button
              size="small"
              variant="secondary"
              disabled={isMutating}
              onClick={() => {
                setIsAdding(false);
                setSelectedNewAreaId("");
                setSelectedNewBranchId(NO_BRANCH);
              }}
            >
              {t("actions.cancel")}
            </Button>
            <Button
              size="small"
              disabled={!selectedNewAreaId || isMutating}
              isLoading={update.isPending}
              onClick={handleAddArea}
            >
              {t("actions.add", "Add")}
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
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>
                {t("stockLocations.deliveryAreas.header")}
              </Table.HeaderCell>
              <Table.HeaderCell>
                {t("stockLocations.deliveryAreas.branch")}
              </Table.HeaderCell>
              <Table.HeaderCell className="w-[1%]" />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {areas.map((area) => (
              <Table.Row key={area.area_sense_id}>
                <Table.Cell>{area.area_name}</Table.Cell>
                <Table.Cell>
                  <Select
                    value={area.stock_location_id ?? NO_BRANCH}
                    disabled={isMutating}
                    onValueChange={(next) =>
                      update.mutate({
                        areaSenseId: area.area_sense_id,
                        branchId: next === NO_BRANCH ? null : next,
                      })
                    }
                  >
                    <Select.Trigger
                      data-testid={`delivery-area-branch-${area.area_sense_id}`}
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
                <Table.Cell className="text-right">
                  <IconButton
                    size="small"
                    variant="transparent"
                    disabled={isMutating}
                    aria-label={`Remove ${area.area_name}`}
                    data-testid={`delivery-area-remove-${area.area_sense_id}`}
                    onClick={() => remove.mutate(area.area_sense_id)}
                  >
                    <Trash className="text-ui-fg-subtle" />
                  </IconButton>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </Container>
  );
};
