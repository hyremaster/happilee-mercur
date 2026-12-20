import { useParams } from "react-router-dom";

import { RouteFocusModal } from "@components/modals";
import { useVendorRoles } from "@hooks/api";

import { RoleEditor } from "../_components/role-editor";

const RoleDetail = () => {
  const { id } = useParams();
  const { roles, isPending } = useVendorRoles();
  const role = roles?.find((candidate) => candidate.id === id);

  return (
    <RouteFocusModal>
      {!isPending && role && <RoleEditor mode="edit" role={role} />}
    </RouteFocusModal>
  );
};

export const Component = RoleDetail;
