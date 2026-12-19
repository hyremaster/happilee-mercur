import { ReactNode } from "react";

import { useVendorAccess } from "@hooks/api/roles";

/**
 * Renders its children only when the signed-in member's role holds the
 * permission (`resource:operation`). While access loads, nothing renders.
 * The API refuses on its own; this keeps buttons honest.
 */
export const Can = ({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) => {
  const { can } = useVendorAccess();
  return can(permission) ? <>{children}</> : null;
};
