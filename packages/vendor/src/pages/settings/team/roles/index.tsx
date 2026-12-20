import { useState } from "react";

import { SquareTwoStack, PencilSquare, Trash } from "@medusajs/icons";
import { Badge, Button, Container, Heading, Table, Text } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { ActionMenu } from "@components/common/action-menu";
import { SingleColumnPage } from "@components/layout/pages";
import {
  useVendorAccess,
  useVendorPermissions,
  useVendorRoles,
  VendorRole,
} from "@hooks/api";

import { UsersTabs } from "../_components/users-tabs";
import { DeleteRoleDialog } from "./_components/delete-role-dialog";
import { NoAccess } from "@components/common/no-access";

const RoleRow = ({
  role,
  roles,
  total,
  canCreate,
}: {
  role: VendorRole;
  roles: VendorRole[];
  total: number;
  canCreate: boolean;
}) => {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState(false);

  const actions = [
    {
      icon: <PencilSquare />,
      label: role.editable ? t("roles.editAction") : t("roles.view"),
      to: role.id,
    },
    ...(canCreate && role.assignable
      ? [{ icon: <SquareTwoStack />, label: t("roles.duplicate"), to: `create?from=${role.id}` }]
      : []),
    ...(role.editable
      ? [{ icon: <Trash />, label: t("roles.delete"), onClick: () => setDeleting(true) }]
      : []),
  ];

  return (
    <Table.Row>
      <Table.Cell>
        <Link to={role.id} className="flex flex-col py-2 outline-none">
          <Text size="small" weight="plus">
            {role.name}
          </Text>
          {role.description && (
            <Text size="small" className="text-ui-fg-subtle">
              {role.description}
            </Text>
          )}
        </Link>
      </Table.Cell>
      <Table.Cell>
        <Badge size="2xsmall" color={role.is_system ? "grey" : "purple"}>
          {role.is_system ? t("roles.builtIn") : t("roles.custom")}
        </Badge>
      </Table.Cell>
      <Table.Cell className="text-right">{role.member_count}</Table.Cell>
      <Table.Cell>
        <Text size="small">
          {role.permissions.length >= total
            ? t("roles.allPermissions", { total })
            : t("roles.permissionCount", { count: role.permissions.length, total })}
        </Text>
        {role.dormant_permissions.length > 0 && (
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("roles.dormant", { count: role.dormant_permissions.length })}
          </Text>
        )}
      </Table.Cell>
      <Table.Cell className="text-right">
        <ActionMenu groups={[{ actions }]} />
        {deleting && (
          <DeleteRoleDialog role={role} roles={roles} open={deleting} onOpenChange={setDeleting} />
        )}
      </Table.Cell>
    </Table.Row>
  );
};

export const RolesListPage = () => {
  const { t } = useTranslation();
  const { roles = [], isPending, isError, error } = useVendorRoles();
  const { total = 0 } = useVendorPermissions();
  const { access, can } = useVendorAccess();
  const canCreate = can("seller_member:create");

  if (access && !can("seller_member:read")) {
    return (
      <SingleColumnPage hasOutlet={false}>
        <NoAccess />
      </SingleColumnPage>
    );
  }

  if (isError) {
    throw error;
  }

  return (
    <SingleColumnPage>
      <UsersTabs />
      <Container className="divide-y p-0">
        <div className="flex items-center justify-between px-6 py-4">
          <div>
            <Heading level="h2">{t("roles.domain")}</Heading>
            <Text className="text-ui-fg-subtle" size="small">
              {t("roles.description")}
            </Text>
          </div>
          {canCreate && (
            <Link to="create">
              <Button size="small" variant="secondary">
                {t("roles.create")}
              </Button>
            </Link>
          )}
        </div>
        <div className="overflow-x-auto">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>{t("roles.columns.name")}</Table.HeaderCell>
                <Table.HeaderCell>{t("roles.columns.type")}</Table.HeaderCell>
                <Table.HeaderCell className="text-right">{t("roles.columns.users")}</Table.HeaderCell>
                <Table.HeaderCell>{t("roles.columns.permissions")}</Table.HeaderCell>
                <Table.HeaderCell />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {!isPending &&
                roles.map((role) => (
                  <RoleRow
                    key={role.id}
                    role={role}
                    roles={roles}
                    total={total}
                    canCreate={canCreate}
                  />
                ))}
            </Table.Body>
          </Table>
        </div>
      </Container>
    </SingleColumnPage>
  );
};

export const Component = RolesListPage;
