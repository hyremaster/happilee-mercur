import { Button, Drawer, Input, Label, Select, Text, toast } from "@medusajs/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCreateBranch } from "../_lib/branch-api";
import { isStockOnly, type Branch } from "../_lib/branch-logic";

const NONE = "__none__";

/** Add a branch: name, address, and whose hours and slots to start from. */
export const AddBranchDrawer = ({
  open,
  onOpenChange,
  branches,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branches: Branch[];
  onCreated: (id: string) => void;
}) => {
  const { t } = useTranslation();
  const create = useCreateBranch();
  const sources = branches.filter((b) => b.is_active && !isStockOnly(b));
  const [name, setName] = useState("");
  const [address1, setAddress1] = useState("");
  const [city, setCity] = useState("");
  const [postal, setPostal] = useState("");
  const [copyFrom, setCopyFrom] = useState(NONE);

  useEffect(() => {
    if (!open) return;
    setName("");
    setAddress1("");
    setCity("");
    setPostal("");
    setCopyFrom(sources[0]?.id ?? NONE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const valid = name.trim() && address1.trim() && /^\d{6}$/.test(postal.trim());

  const submit = () =>
    create.mutate(
      {
        name: name.trim(),
        address: { address_1: address1.trim(), city: city.trim() || null, postal_code: postal.trim(), country_code: "in" },
        commerce_type: "local_delivery",
        fulfillment_methods: ["delivery"],
        ...(copyFrom !== NONE ? { copy_from_location_id: copyFrom } : {}),
      },
      {
        onSuccess: ({ location }) => {
          const source = sources.find((b) => b.id === copyFrom);
          toast.success(
            source
              ? t("branches.add.createdCopied", { name: location.name, source: source.name })
              : t("branches.add.created", { name: location.name })
          );
          onOpenChange(false);
          onCreated(location.id);
        },
        onError: (e: Error) => toast.error(e.message),
      }
    );

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{t("branches.add.title")}</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-4 overflow-y-auto">
          <div className="flex flex-col gap-1">
            <Label size="small" htmlFor="branch-name">
              {t("branches.add.name")}
            </Label>
            <Input id="branch-name" value={name} onChange={(e) => setName(e.target.value)} />
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("branches.add.nameHint")}
            </Text>
          </div>
          <div className="flex flex-col gap-1">
            <Label size="small" htmlFor="branch-address">
              {t("branches.add.address")}
            </Label>
            <Input id="branch-address" value={address1} onChange={(e) => setAddress1(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <Label size="small" htmlFor="branch-city">
                {t("branches.add.city")}
              </Label>
              <Input id="branch-city" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1">
              <Label size="small" htmlFor="branch-pincode">
                {t("branches.add.pincode")}
              </Label>
              <Input
                id="branch-pincode"
                inputMode="numeric"
                maxLength={6}
                value={postal}
                onChange={(e) => setPostal(e.target.value.replace(/\D/g, ""))}
              />
            </div>
          </div>
          <Text size="xsmall" className="text-ui-fg-subtle -mt-2">
            {t("branches.add.pinHint")}
          </Text>
          <div className="flex flex-col gap-1">
            <Label size="small">{t("branches.add.copyFrom")}</Label>
            <Select value={copyFrom} onValueChange={setCopyFrom}>
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {sources.map((b) => (
                  <Select.Item key={b.id} value={b.id}>
                    {b.name}
                  </Select.Item>
                ))}
                <Select.Item value={NONE}>{t("branches.add.copyNone")}</Select.Item>
              </Select.Content>
            </Select>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("branches.add.copyHint")}
            </Text>
          </div>
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              {t("actions.cancel")}
            </Button>
          </Drawer.Close>
          <Button size="small" disabled={!valid} isLoading={create.isPending} onClick={submit} data-testid="branches-add-submit">
            {t("branches.add.submit")}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
};
