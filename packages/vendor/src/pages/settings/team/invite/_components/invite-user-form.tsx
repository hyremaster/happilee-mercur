import { zodResolver } from "@hookform/resolvers/zod";
import i18n from "i18next";
import {
  Alert,
  Button,
  Container,
  Heading,
  Input,
  StatusBadge,
  Text,
  Tooltip,
  toast,
} from "@medusajs/ui";
import { createColumnHelper } from "@tanstack/react-table";
import { format } from "date-fns";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Trans, useTranslation } from "react-i18next";
import * as zod from "zod";

import { Form } from "@components/common/form";

/** Copies text, with a toast either way. */
const copyLink = async (url: string, done: string) => {
  try {
    await navigator.clipboard.writeText(url);
    toast.success(done);
  } catch {
    toast.error(url);
  }
};
import { RouteFocusModal } from "@components/modals";
import { _DataTable } from "@components/table/data-table";
import { KeyboundForm } from "@components/utilities/keybound-form/keybound-form";
import {
  buildInviteUrl,
  useMe,
  useCreateInvite,
  useInviteLink,
  useInvites,
  useVendorAccess,
  useVendorRoles,
} from "@hooks/api";
import { Link as LinkIcon } from "@medusajs/icons";
import { ActionMenu } from "@components/common/action-menu";
import { useUserInviteTableQuery } from "@hooks/table/query";
import { useDataTable } from "@hooks/use-data-table";
import { isFetchError } from "@lib/is-fetch-error";
import { MemberInviteDTO } from "@mercurjs/types";

import { BranchAccessField } from "../../_components/branch-access-field";
import { RoleSelect } from "../../_components/role-select";

const InviteUserSchema = zod.object({
  email: zod
    .string()
    .email({ message: i18n.t("users.inviteForm.validation.emailInvalid") }),
  role_id: zod
    .string()
    .min(1, { message: i18n.t("users.inviteForm.validation.roleRequired") }),
  location_access: zod.enum(["all", "selected"]),
  location_ids: zod.array(zod.string()),
});

const PAGE_SIZE = 10;
const PREFIX = "usr_invite";

export const InviteUserForm = () => {
  const { t } = useTranslation();
  const [lastInvite, setLastInvite] = useState<{ email: string; url: string } | null>(null);
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;

  const form = useForm<zod.infer<typeof InviteUserSchema>>({
    defaultValues: {
      email: "",
      role_id: "",
      location_access: "all",
      location_ids: [],
    },
    resolver: zodResolver(InviteUserSchema),
  });

  const { raw, searchParams } = useUserInviteTableQuery({
    prefix: PREFIX,
    pageSize: PAGE_SIZE,
  });

  const {
    member_invites,
    count,
    isPending: isLoading,
    isError,
    error,
  } = useInvites(sellerId!, searchParams);

  const columns = useColumns(sellerId!);

  const { table } = useDataTable({
    data: (member_invites as MemberInviteDTO[]) ?? [],
    columns,
    count,
    enablePagination: true,
    getRowId: (row: MemberInviteDTO) => row.id,
    pageSize: PAGE_SIZE,
    prefix: PREFIX,
  });

  const { mutateAsync, isPending } = useCreateInvite(sellerId!);

  const handleSubmit = form.handleSubmit(async (values) => {
    try {
      if (values.location_access === "selected" && !values.location_ids.length) {
        form.setError("root", {
          type: "manual",
          message: t("users.branchAccess.required"),
        });
        return;
      }
      const created = (await mutateAsync({
        email: values.email,
        role_id: values.role_id,
        location_access: values.location_access,
        location_ids:
          values.location_access === "selected" ? values.location_ids : null,
      })) as { member_invite?: { email?: string; token?: string } };
      const token = created?.member_invite?.token;
      setLastInvite(token ? { email: values.email, url: buildInviteUrl(token) } : null);
      form.reset();
    } catch (error) {
      if (isFetchError(error) && error.status === 400) {
        form.setError("root", {
          type: "manual",
          message: error.message,
        });
        return;
      }
    }
  });

  if (isError) {
    throw error;
  }

  return (
    <RouteFocusModal.Form form={form}>
      <KeyboundForm
        onSubmit={handleSubmit}
        className="flex h-full flex-col overflow-hidden"
      >
        <RouteFocusModal.Header />
        <RouteFocusModal.Body className="flex flex-1 flex-col overflow-hidden">
          <div className="flex flex-1 flex-col items-center overflow-y-auto">
            <div className="flex w-full max-w-[720px] flex-col gap-y-8 px-2 py-16">
              <div>
                <Heading>{t("users.inviteUser")}</Heading>
                <Text size="small" className="text-ui-fg-subtle">
                  {t("users.inviteUserHint")}
                </Text>
              </div>

              {lastInvite && (
                <div className="flex flex-col gap-y-2 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-4">
                  <Text size="small" weight="plus">
                    {t("users.inviteLink.created", { email: lastInvite.email })}
                  </Text>
                  <div className="flex items-center gap-x-2">
                    <div className="min-w-0 flex-1">
                      <Input readOnly value={lastInvite.url} aria-label={t("users.copyInviteLink")} />
                    </div>
                    <Button
                      type="button"
                      size="small"
                      variant="secondary"
                      onClick={() => copyLink(lastInvite.url, t("users.inviteLink.copied"))}
                    >
                      {t("users.inviteLink.copy")}
                    </Button>
                  </div>
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {t("users.inviteLink.hint")}
                  </Text>
                </div>
              )}

              {form.formState.errors.root && (
                <Alert
                  variant="error"
                  dismissible={false}
                  className="text-balance"
                >
                  {form.formState.errors.root.message}
                </Alert>
              )}

              <div className="flex flex-col gap-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <Form.Field
                    control={form.control}
                    name="email"
                    render={({ field }) => {
                      return (
                        <Form.Item>
                          <Form.Label>{t("fields.email")}</Form.Label>
                          <Form.Control>
                            <Input {...field} />
                          </Form.Control>
                          <Form.ErrorMessage />
                        </Form.Item>
                      );
                    }}
                  />
                  <Form.Field
                    control={form.control}
                    name="role_id"
                    render={({ field: { onChange, ref, value, name } }) => {
                      return (
                        <Form.Item>
                          <Form.Label>{t("fields.role")}</Form.Label>
                          <Form.Control>
                            <RoleSelect
                              ref={ref}
                              value={value}
                              name={name}
                              onChange={onChange}
                            />
                          </Form.Control>
                          <Form.ErrorMessage />
                        </Form.Item>
                      );
                    }}
                  />
                </div>
                <BranchAccessField
                  value={{
                    location_access: form.watch("location_access"),
                    location_ids: form.watch("location_ids"),
                  }}
                  onChange={(next) => {
                    form.setValue("location_access", next.location_access);
                    form.setValue("location_ids", next.location_ids);
                  }}
                />
                <div className="flex items-center justify-end">
                  <Button
                    size="small"
                    variant="secondary"
                    type="submit"
                    isLoading={isPending}
                  >
                    {t("users.sendInvite")}
                  </Button>
                </div>
              </div>
              <div className="flex flex-col gap-y-4">
                <Heading level="h2">{t("users.pendingInvites")}</Heading>
                <Container className="overflow-hidden p-0">
                  <_DataTable
                    table={table}
                    columns={columns}
                    count={count}
                    pageSize={PAGE_SIZE}
                    pagination
                    isLoading={isLoading}
                    queryObject={raw}
                    prefix={PREFIX}
                    orderBy={[
                      { key: "email", label: t("fields.email") },
                      {
                        key: "created_at",
                        label: t("fields.createdAt"),
                      },
                    ]}
                  />
                </Container>
              </div>
            </div>
          </div>
        </RouteFocusModal.Body>
      </KeyboundForm>
    </RouteFocusModal.Form>
  );
};

const columnHelper = createColumnHelper<MemberInviteDTO>();

const InviteActions = ({ invite, sellerId }: { invite: MemberInviteDTO; sellerId: string }) => {
  const { t } = useTranslation();
  const { can } = useVendorAccess();
  const { mutateAsync } = useInviteLink(sellerId);

  if (invite.accepted || !can("seller_member:create")) {
    return null;
  }

  const copy = async () => {
    try {
      const { token, renewed } = await mutateAsync(invite.id);
      await copyLink(
        buildInviteUrl(token),
        renewed ? t("users.inviteLink.renewed") : t("users.inviteLink.copied"),
      );
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  return (
    <ActionMenu
      groups={[
        {
          actions: [
            { icon: <LinkIcon />, label: t("users.copyInviteLink"), onClick: copy },
          ],
        },
      ]}
    />
  );
};

const useColumns = (sellerId: string) => {
  const { t } = useTranslation();
  const { roles = [] } = useVendorRoles();
  const roleNames = useMemo(
    () => new Map(roles.map((role) => [role.id, role.name])),
    [roles],
  );

  return useMemo(
    () => [
      columnHelper.accessor("email", {
        header: t("fields.email"),
        cell: ({ getValue }) => getValue(),
      }),
      columnHelper.accessor("role_id", {
        header: t("fields.role"),
        cell: ({ getValue }) => roleNames.get(getValue()) ?? "-",
      }),
      columnHelper.accessor("accepted", {
        header: t("fields.status"),
        cell: ({ getValue, row }) => {
          const accepted = getValue();
          const expired = new Date(row.original.expires_at) < new Date();

          if (accepted) {
            return (
              <Tooltip
                content={t("users.acceptedOnDate", {
                  date: format(
                    new Date(row.original.updated_at),
                    "dd MMM, yyyy",
                  ),
                })}
              >
                <StatusBadge color="green">
                  {t("users.inviteStatus.accepted")}
                </StatusBadge>
              </Tooltip>
            );
          }

          if (expired) {
            return (
              <Tooltip
                content={t("users.expiredOnDate", {
                  date: format(
                    new Date(row.original.expires_at),
                    "dd MMM, yyyy",
                  ),
                })}
              >
                <StatusBadge color="red">
                  {t("users.inviteStatus.expired")}
                </StatusBadge>
              </Tooltip>
            );
          }

          return (
            <Tooltip
              content={
                <Trans
                  i18nKey={"users.validFromUntil"}
                  components={[
                    <span key="from" className="font-medium" />,
                    <span key="until" className="font-medium" />,
                  ]}
                  values={{
                    from: format(
                      new Date(row.original.created_at),
                      "dd MMM, yyyy",
                    ),
                    until: format(
                      new Date(row.original.expires_at),
                      "dd MMM, yyyy",
                    ),
                  }}
                />
              }
            >
              <StatusBadge color="orange">
                {t("users.inviteStatus.pending")}
              </StatusBadge>
            </Tooltip>
          );
        },
      }),
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => <InviteActions invite={row.original} sellerId={sellerId} />,
      }),
    ],
    [t, roleNames, sellerId],
  );
};
