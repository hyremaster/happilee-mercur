import { forwardRef } from "react";

import { Select } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { useVendorPermissions, useVendorRoles } from "@hooks/api";

type Props = {
  value?: string;
  onChange: (value: string) => void;
  name?: string;
};

/** Built-in and store roles; ones with permissions the signed-in user lacks are disabled. */
export const RoleSelect = forwardRef<HTMLButtonElement, Props>(
  ({ value, onChange, name }, ref) => {
    const { t } = useTranslation();
    const { roles = [] } = useVendorRoles();
    const { total = 0 } = useVendorPermissions();

    return (
      <Select value={value} onValueChange={onChange} name={name}>
        <Select.Trigger ref={ref}>
          <Select.Value placeholder={t("users.selectRole")} />
        </Select.Trigger>
        <Select.Content>
          {roles.map((role) => (
            <Select.Item key={role.id} value={role.id} disabled={!role.assignable}>
              <span className="flex w-full items-center justify-between gap-x-4">
                <span>{role.name}</span>
                <span className="text-ui-fg-subtle txt-compact-xsmall">
                  {role.assignable
                    ? t("roles.permissionCount", {
                        count: role.permissions.length,
                        total,
                      })
                    : t("users.roleNotAssignable")}
                </span>
              </span>
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    );
  }
);
RoleSelect.displayName = "RoleSelect";
