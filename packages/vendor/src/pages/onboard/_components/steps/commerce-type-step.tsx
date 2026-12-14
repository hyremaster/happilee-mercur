import { RefreshCw01 } from "@happilee-app/icons";
import { Spinner } from "@medusajs/icons";
import {
  Button,
  InputField,
  StatusDot,
  Table,
  TableBody,
  TableHeader,
  Column,
  Row,
  Cell,
  Toggle,
} from "@happilee-app/ui";
import type { CommerceConfig } from "../types";
import { getOrderStatusDisplayNameError } from "../commerce-type";
import {
  clampFieldLength,
  FIELD_LIMIT_ORDER_STATUS_DISPLAY_NAME,
} from "../field-limits";

export {
  getOrderStatusDisplayNameError,
  isCommerceTypeValid,
  ORDER_STATUS_DISPLAY_NAME_REQUIRED_MESSAGE,
} from "../commerce-type";

type CommerceTypeStepProps = {
  data: CommerceConfig;
  onChange?: (patch: Partial<CommerceConfig>) => void;
  onResetStatuses: () => void;
  onUpdateStatus: (id: string, patch: { displayName?: string; active?: boolean }) => void;
  isLoadingStatuses: boolean;
  isStatusesError: boolean;
  onRetryStatuses: () => void;
  isResetDisabled: boolean;
};

type OrderStatusesTableProps = {
  orderStatuses: CommerceConfig["orderStatuses"];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onResetStatuses: () => void;
  onUpdateStatus: (id: string, patch: { displayName?: string; active?: boolean }) => void;
  isResetDisabled: boolean;
};

function OrderStatusesTable({
  orderStatuses,
  isLoading,
  isError,
  onRetry,
  onResetStatuses,
  onUpdateStatus,
  isResetDisabled,
}: OrderStatusesTableProps) {
  return (
    <div className="flex w-full flex-col gap-lg">
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center gap-xxs text-sm font-medium text-text-secondary">
          <span>Set order statuses</span>
          <span className="text-text-brand" aria-hidden="true">*</span>
        </div>
        <Button
          hierarchy="ghost"
          size="sm"
          iconLeading={<RefreshCw01 />}
          onPress={onResetStatuses}
          isDisabled={isResetDisabled}
        >
          Reset to defaults
        </Button>
      </div>

      {isError ? (
        <div className="flex flex-col gap-sm rounded-md border border-border-secondary bg-bg-secondary px-lg py-md">
          <p className="text-sm text-text-secondary">
            We couldn&apos;t load order statuses right now.
          </p>
          <Button
            hierarchy="secondary"
            size="sm"
            iconLeading={<RefreshCw01 />}
            onPress={onRetry}
          >
            Try again
          </Button>
        </div>
      ) : (
        <div className="w-full overflow-hidden rounded-md border border-border-secondary">
          <Table aria-label="Order statuses">
            <TableHeader>
              <Column isRowHeader allowsSorting>
                Standard status
              </Column>
              <Column helpText="The name customers will see for this status">
                Display name
              </Column>
              <Column>Active</Column>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <Row>
                  <Cell colSpan={3}>
                    <div className="flex items-center justify-center gap-sm py-lg">
                      <Spinner className="animate-spin text-text-tertiary" />
                      <span className="text-sm text-text-secondary">Loading statuses...</span>
                    </div>
                  </Cell>
                </Row>
              ) : (
                orderStatuses.map((row) => {
                  const displayNameError = getOrderStatusDisplayNameError(row);

                  return (
                    <Row key={row.id}>
                      <Cell>
                        <span className="inline-flex items-center gap-xs">
                          <StatusDot color={row.color} />
                          <span className="text-sm font-medium text-text-secondary">{row.label}</span>
                          {row.required ? (
                            <span className="text-text-brand" aria-hidden="true">*</span>
                          ) : (
                            <span className="font-normal text-text-tertiary">(optional)</span>
                          )}
                        </span>
                      </Cell>
                      <Cell>
                        <InputField
                          aria-label={`Display name for ${row.label}`}
                          value={row.displayName}
                          onChange={(v) =>
                            onUpdateStatus(row.id, {
                              displayName: clampFieldLength(
                                v,
                                FIELD_LIMIT_ORDER_STATUS_DISPLAY_NAME,
                              ),
                            })
                          }
                          size="sm"
                          isDisabled={row.required}
                          isInvalid={!!displayNameError}
                          errorMessage={displayNameError}
                        />
                      </Cell>
                      <Cell>
                        <Toggle
                          aria-label={`${row.label} active`}
                          isSelected={row.active}
                          onChange={(active) => onUpdateStatus(row.id, { active })}
                          isDisabled={row.required}
                          size="sm"
                        />
                      </Cell>
                    </Row>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

export const CommerceTypeStep = ({
  data,
  onResetStatuses,
  onUpdateStatus,
  isLoadingStatuses,
  isStatusesError,
  onRetryStatuses,
  isResetDisabled,
}: CommerceTypeStepProps) => {
  return (
    <div className="flex w-full flex-col items-start gap-4xl">
      <OrderStatusesTable
        orderStatuses={data.orderStatuses}
        isLoading={isLoadingStatuses}
        isError={isStatusesError}
        onRetry={onRetryStatuses}
        onResetStatuses={onResetStatuses}
        onUpdateStatus={onUpdateStatus}
        isResetDisabled={isResetDisabled}
      />
    </div>
  );
};
