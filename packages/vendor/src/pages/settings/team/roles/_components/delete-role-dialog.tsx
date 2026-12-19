import { useState } from "react";

import { Label, Prompt, Select, toast } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { useDeleteRole, VendorRole } from "@hooks/api";

type Props = {
  role: VendorRole;
  roles: VendorRole[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Confirms deleting a role; when people have it, asks which role they move to. */
export const DeleteRoleDialog = ({ role, roles, open, onOpenChange }: Props) => {
  const { t } = useTranslation();
  const targets = roles.filter((candidate) => candidate.id !== role.id && candidate.assignable);
  const [moveTo, setMoveTo] = useState<string | undefined>(targets[0]?.id);
  const { mutateAsync, isPending } = useDeleteRole(role.id);

  const confirm = async () => {
    try {
      await mutateAsync({ reassign_to: role.member_count ? moveTo : undefined });
      toast.success(t("roles.toast.deleted"));
      onOpenChange(false);
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  return (
    <Prompt open={open} onOpenChange={onOpenChange}>
      <Prompt.Content>
        <Prompt.Header>
          <Prompt.Title>{t("roles.deleteDialog.title", { name: role.name })}</Prompt.Title>
          <Prompt.Description>
            {role.member_count
              ? t("roles.deleteDialog.withUsers", { count: role.member_count })
              : t("roles.deleteDialog.noUsers")}
          </Prompt.Description>
        </Prompt.Header>
        {role.member_count > 0 && (
          <div className="flex flex-col gap-y-2 px-6 pb-4">
            <Label weight="plus">{t("roles.deleteDialog.moveTo")}</Label>
            <Select value={moveTo} onValueChange={setMoveTo}>
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {targets.map((target) => (
                  <Select.Item key={target.id} value={target.id}>
                    {target.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
        )}
        <Prompt.Footer>
          <Prompt.Cancel>{t("actions.cancel")}</Prompt.Cancel>
          <Prompt.Action
            onClick={(event) => {
              event.preventDefault();
              if (!isPending) {
                void confirm();
              }
            }}
          >
            {t("roles.deleteDialog.confirm")}
          </Prompt.Action>
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  );
};
