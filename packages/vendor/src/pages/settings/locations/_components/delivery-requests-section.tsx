import { Container, Heading, Select, Table, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useMe } from "@hooks/api/members";
import { useDate } from "@hooks/use-date";
import { fetchQuery } from "@lib/client";

type Requested = {
  postal_code: string;
  requests: number;
  customers: number;
  last_requested_at: string;
};

const PERIODS = [30, 90, 365] as const;

/**
 * Pincodes customers asked the store to deliver to ("Notify me when you
 * deliver here"), most requested first. Helps decide where to add delivery
 * areas.
 */
export const DeliveryRequestsSection = () => {
  const { t } = useTranslation();
  const { getRelativeDate } = useDate();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;
  const [days, setDays] = useState<(typeof PERIODS)[number]>(90);

  const { data, isPending, isError, error } = useQuery({
    queryKey: ["store-delivery-requests", sellerId ?? "", days],
    enabled: !!sellerId,
    queryFn: async () =>
      (await fetchQuery(`/vendor/store-onboarding/${sellerId}/delivery-requests`, {
        method: "GET",
        query: { days },
      })) as { requests: Requested[]; total_requests: number; days: number },
  });

  if (isError) {
    throw error;
  }

  const requests = data?.requests ?? [];

  return (
    <Container className="divide-y p-0" data-testid="delivery-requests-section">
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">{t("stockLocations.deliveryRequests.header")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("stockLocations.deliveryRequests.hint")}
          </Text>
        </div>
        <Select
          size="small"
          value={String(days)}
          onValueChange={(next) => setDays(Number(next) as (typeof PERIODS)[number])}
        >
          <Select.Trigger className="w-fit" data-testid="delivery-requests-period">
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            {PERIODS.map((period) => (
              <Select.Item key={period} value={String(period)}>
                {t("stockLocations.deliveryRequests.lastDays", { count: period })}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      </div>

      {isPending ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("labels.loading")}
          </Text>
        </div>
      ) : !requests.length ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("stockLocations.deliveryRequests.empty")}
          </Text>
        </div>
      ) : (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>{t("stockLocations.deliveryRequests.pincode")}</Table.HeaderCell>
              <Table.HeaderCell>{t("stockLocations.deliveryRequests.requests")}</Table.HeaderCell>
              <Table.HeaderCell>{t("stockLocations.deliveryRequests.customers")}</Table.HeaderCell>
              <Table.HeaderCell>{t("stockLocations.deliveryRequests.lastRequested")}</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {requests.map((row) => (
              <Table.Row key={row.postal_code} data-testid={`delivery-request-${row.postal_code}`}>
                <Table.Cell>{row.postal_code}</Table.Cell>
                <Table.Cell>{row.requests}</Table.Cell>
                <Table.Cell>{row.customers}</Table.Cell>
                <Table.Cell>{getRelativeDate(row.last_requested_at)}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </Container>
  );
};
