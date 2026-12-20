import { useState } from "react";

import { Button, Heading, Label, Text, toast } from "@medusajs/ui";
import { SellerMemberDTO } from "@mercurjs/types";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import { RouteDrawer, useRouteModal } from "@components/modals";
import { useMe, useSellerMembers, useUpdateMemberAccess, useVendorRoles } from "@hooks/api";
import { AccessSummary } from "../../_components/access-summary";

import {
  BranchAccessField,
  BranchAccessValue,
} from "../../_components/branch-access-field";
import { RoleSelect } from "../../_components/role-select";

const EditAccessForm = ({
  member,
  sellerId,
}: {
  member: SellerMemberDTO;
  sellerId: string;
}) => {
  const { t } = useTranslation();
  const { handleSuccess } = useRouteModal();
  const [roleId, setRoleId] = useState(member.role_id);
  const [branches, setBranches] = useState<BranchAccessValue>({
    location_access: member.location_access === "selected" ? "selected" : "all",
    location_ids: member.location_ids ?? [],
  });
  const { mutateAsync, isPending } = useUpdateMemberAccess(sellerId, member.id);
  const { roles = [] } = useVendorRoles();
  const role = roles.find((r) => r.id === roleId);

  const save = async () => {
    if (branches.location_access === "selected" && !branches.location_ids.length) {
      toast.error(t("users.branchAccess.required"));
      return;
    }
    try {
      await mutateAsync({
        role_id: roleId,
        location_access: branches.location_access,
        location_ids:
          branches.location_access === "selected" ? branches.location_ids : null,
      });
      toast.success(t("users.accessSaved"));
      handleSuccess();
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <RouteDrawer.Body className="flex flex-1 flex-col gap-y-8 overflow-y-auto">
        <div className="flex flex-col gap-y-2">
          <div>
            <Label weight="plus">{t("fields.role")}</Label>
            <Text size="small" className="text-ui-fg-subtle">
              {t("users.roleHint")}
            </Text>
          </div>
          <RoleSelect value={roleId} onChange={setRoleId} />
        </div>
        {role && <AccessSummary permissions={role.permissions} />}
        <BranchAccessField value={branches} onChange={setBranches} />
        <div className="flex flex-col gap-y-1 rounded-lg bg-ui-bg-subtle px-3 py-2">
          <Text size="small" className="text-ui-fg-subtle">
            {t("users.branchNotes.customers")}
          </Text>
          <Text size="small" className="text-ui-fg-subtle">
            {t("users.branchNotes.movedOrders")}
          </Text>
        </div>
      </RouteDrawer.Body>
      <RouteDrawer.Footer>
        <div className="flex items-center gap-x-2">
          <RouteDrawer.Close asChild>
            <Button size="small" variant="secondary">
              {t("actions.cancel")}
            </Button>
          </RouteDrawer.Close>
          <Button size="small" onClick={save} isLoading={isPending}>
            {t("actions.save")}
          </Button>
        </div>
      </RouteDrawer.Footer>
    </div>
  );
};

export const TeamMemberAccess = () => {
  const { t } = useTranslation();
  const { member_id } = useParams();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;
  const { seller_members, isPending } = useSellerMembers(sellerId!, { limit: 500 });
  const member = (seller_members as SellerMemberDTO[] | undefined)?.find(
    (row) => row.id === member_id
  );

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <Heading>{t("users.editAccess")}</Heading>
        <RouteDrawer.Description>
          {t("users.editAccessHint", { name: member?.member?.email ?? "" })}
        </RouteDrawer.Description>
      </RouteDrawer.Header>
      {!isPending && member && sellerId && (
        <EditAccessForm member={member} sellerId={sellerId} />
      )}
    </RouteDrawer>
  );
};
