import { Container, Heading, Select, Table, Text, toast } from "@medusajs/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useMe } from "@hooks/api/members";
import { fetchQuery } from "@lib/client";
import { queryClient } from "@lib/query-client";

type DeliveryArea = {
  area_sense_id: string;
  area_name: string;
  stock_location_id: string | null;
};

type Branch = { id: string; name: string };

const NO_BRANCH = "__none__";
const areasKey = (sellerId: string) => ["store-delivery-areas", sellerId];

/**
 * The store's delivery areas, each with the branch that serves it. A
 * customer's pincode is matched to an area, and that area's branch fulfils the
 * order and decides the stock the storefront shows.
 */
export const DeliveryAreasSection = ({ branches }: { branches: Branch[] }) => {
  const { t } = useTranslation();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;

  const { data, isPending, isError, error } = useQuery({
    queryKey: areasKey(sellerId ?? ""),
    enabled: !!sellerId,
    queryFn: async () =>
      (await fetchQuery(`/vendor/store-onboarding/${sellerId}/delivery-areas`, {
        method: "GET",
      })) as { delivery_areas: DeliveryArea[] },
  });

  const update = useMutation({
    mutationFn: ({ areaSenseId, branchId }: { areaSenseId: string; branchId: string | null }) =>
      fetchQuery(
        `/vendor/store-onboarding/${sellerId}/delivery-areas/${encodeURIComponent(areaSenseId)}`,
        { method: "POST", body: { stock_location_id: branchId } },
      ),
    onSuccess: () => {
      toast.success(t("stockLocations.deliveryAreas.saved"));
      queryClient.invalidateQueries({ queryKey: areasKey(sellerId ?? "") });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isError) {
    throw error;
  }

  const areas = data?.delivery_areas ?? [];

  return (
    <Container className="divide-y p-0" data-testid="delivery-areas-section">
      <div className="flex flex-col gap-y-1 px-6 py-4">
        <Heading level="h2">{t("stockLocations.deliveryAreas.header")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t("stockLocations.deliveryAreas.hint")}
        </Text>
      </div>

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
              <Table.HeaderCell>{t("stockLocations.deliveryAreas.header")}</Table.HeaderCell>
              <Table.HeaderCell>{t("stockLocations.deliveryAreas.branch")}</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {areas.map((area) => (
              <Table.Row key={area.area_sense_id}>
                <Table.Cell>{area.area_name}</Table.Cell>
                <Table.Cell>
                  <Select
                    value={area.stock_location_id ?? NO_BRANCH}
                    disabled={update.isPending}
                    onValueChange={(next) =>
                      update.mutate({
                        areaSenseId: area.area_sense_id,
                        branchId: next === NO_BRANCH ? null : next,
                      })
                    }
                  >
                    <Select.Trigger data-testid={`delivery-area-branch-${area.area_sense_id}`}>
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
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </Container>
  );
};
