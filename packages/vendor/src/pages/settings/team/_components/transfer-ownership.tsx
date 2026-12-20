import { useState } from "react";

import { Button, Container, Heading, Input, Label, Select, Text, toast } from "@medusajs/ui";
import { SellerMemberDTO } from "@mercurjs/types";
import { useTranslation } from "react-i18next";

import { useMe, useSellerMembers, useTransferOwnership } from "@hooks/api";

import { memberName } from "./team-format";

/** Owner only: hand the store to another member, confirmed by typing the store name. */
export const TransferOwnership = () => {
  const { t } = useTranslation();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;
  const storeName = seller_member?.seller?.name ?? "";
  const { seller_members = [] } = useSellerMembers(sellerId!, { limit: 500 });
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [confirm, setConfirm] = useState("");
  const transfer = useTransferOwnership(sellerId);

  if (!seller_member?.is_owner) {
    return null;
  }

  const others = (seller_members as SellerMemberDTO[]).filter((m) => !m.is_owner);
  const matches = confirm.trim().toLowerCase() === storeName.trim().toLowerCase();

  const submit = async () => {
    try {
      await transfer.mutateAsync({ seller_member_id: target, confirm_name: confirm });
      toast.success(t("team.transfer.done"));
      setOpen(false);
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  return (
    <Container className="flex flex-col gap-y-4 px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Heading level="h2">{t("team.transfer.title")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("team.transfer.hint")}
          </Text>
        </div>
        {!open && (
          <Button size="small" variant="secondary" onClick={() => setOpen(true)} disabled={!others.length}>
            {t("team.transfer.start")}
          </Button>
        )}
      </div>
      {open && (
        <div className="flex flex-col gap-y-3 rounded-lg border border-ui-border-base p-4">
          <Text size="small">{t("team.transfer.warning")}</Text>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-y-1.5">
              <Label size="small" weight="plus">
                {t("team.transfer.newOwner")}
              </Label>
              <Select value={target} onValueChange={setTarget}>
                <Select.Trigger>
                  <Select.Value placeholder={t("team.transfer.choose")} />
                </Select.Trigger>
                <Select.Content>
                  {others.map((m) => (
                    <Select.Item key={m.id} value={m.id}>
                      {memberName(m.member)}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
            <div className="flex flex-col gap-y-1.5">
              <Label size="small" weight="plus" htmlFor="transfer-confirm">
                {t("team.transfer.typeName", { name: storeName })}
              </Label>
              <Input
                id="transfer-confirm"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>
          <div className="flex justify-end gap-x-2">
            <Button size="small" variant="secondary" onClick={() => setOpen(false)}>
              {t("actions.cancel")}
            </Button>
            <Button
              size="small"
              variant="danger"
              disabled={!target || !matches}
              isLoading={transfer.isPending}
              onClick={submit}
            >
              {t("team.transfer.confirm")}
            </Button>
          </div>
        </div>
      )}
    </Container>
  );
};
