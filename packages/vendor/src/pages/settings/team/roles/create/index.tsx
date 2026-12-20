import { useSearchParams } from "react-router-dom";

import { RouteFocusModal } from "@components/modals";
import { useVendorRoles } from "@hooks/api";

import { RoleEditor } from "../_components/role-editor";

const RoleCreate = () => {
  const [params] = useSearchParams();
  const fromId = params.get("from");
  const { roles, isPending } = useVendorRoles();
  const fromRole = fromId ? roles?.find((role) => role.id === fromId) : undefined;

  return (
    <RouteFocusModal>
      {!isPending && <RoleEditor mode="create" fromRole={fromRole} />}
    </RouteFocusModal>
  );
};

export const Component = RoleCreate;
