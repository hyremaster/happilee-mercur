import { useMemo, useState } from "react";

import { Button, Checkbox, Input, Label, RadioGroup, Text, clx } from "@medusajs/ui";
import { SellerMemberLocationAccess } from "@mercurjs/types";
import { useTranslation } from "react-i18next";

import { useStockLocations, useVendorAccess } from "@hooks/api";

export type BranchAccessValue = {
  location_access: SellerMemberLocationAccess;
  location_ids: string[];
};

type Props = {
  value: BranchAccessValue;
  onChange: (value: BranchAccessValue) => void;
};

/**
 * All branches, or a checklist of the store's branches. Someone limited to
 * some branches can only give those, and can't give "all branches".
 */
export const BranchAccessField = ({ value, onChange }: Props) => {
  const { t } = useTranslation();
  const { access } = useVendorAccess();
  const [search, setSearch] = useState("");
  const { stock_locations = [] } = useStockLocations({ limit: 500, fields: "id,name" });

  const actorAll = !access || access.is_owner || access.location_access === "all";
  const mayPick = (id: string) => actorAll || access.location_ids.includes(id);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (stock_locations as { id: string; name: string }[])
      .filter((location) => !q || location.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [stock_locations, search]);

  const setIds = (ids: string[]) => onChange({ ...value, location_ids: ids });

  return (
    <div className="flex flex-col gap-y-3">
      <div>
        <Label weight="plus">{t("users.branchAccess.label")}</Label>
        <Text size="small" className="text-ui-fg-subtle">
          {t("users.branchAccess.hint")}
        </Text>
      </div>
      <RadioGroup
        value={value.location_access}
        onValueChange={(next) =>
          onChange({ ...value, location_access: next as SellerMemberLocationAccess })
        }
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
      >
        <RadioGroup.ChoiceBox
          value="all"
          disabled={!actorAll}
          label={t("users.branchAccess.all")}
          description={
            actorAll ? t("users.branchAccess.allHint") : t("users.branchAccess.allDisabled")
          }
        />
        <RadioGroup.ChoiceBox
          value="selected"
          label={t("users.branchAccess.selected")}
          description={t("users.branchAccess.selectedHint")}
        />
      </RadioGroup>

      {value.location_access === "selected" && (
        <div className="overflow-hidden rounded-lg border border-ui-border-base">
          <div className="flex items-center gap-x-2 border-b border-ui-border-base bg-ui-bg-subtle px-3 py-2">
            <Input
              size="small"
              type="search"
              aria-label={t("general.search")}
              placeholder={t("general.search")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="flex-1"
            />
            <Button
              type="button"
              size="small"
              variant="transparent"
              onClick={() =>
                setIds(
                  Array.from(
                    new Set([
                      ...value.location_ids,
                      ...visible.filter((l) => mayPick(l.id)).map((l) => l.id),
                    ])
                  )
                )
              }
            >
              {t("users.branchAccess.selectAll")}
            </Button>
            <Button
              type="button"
              size="small"
              variant="transparent"
              onClick={() =>
                setIds(
                  value.location_ids.filter(
                    (id) => !mayPick(id) || !visible.some((l) => l.id === id)
                  )
                )
              }
            >
              {t("users.branchAccess.clear")}
            </Button>
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {visible.length === 0 && (
              <Text size="small" className="px-3 py-2 text-ui-fg-subtle">
                {t("users.branchAccess.noBranches")}
              </Text>
            )}
            {visible.map((location) => {
              const checked = value.location_ids.includes(location.id);
              const disabled = !mayPick(location.id);
              const id = `branch-${location.id}`;
              return (
                <div
                  key={location.id}
                  className={clx(
                    "flex items-center gap-x-3 px-3 py-1.5",
                    disabled && "text-ui-fg-muted"
                  )}
                >
                  <Checkbox
                    id={id}
                    checked={checked}
                    disabled={disabled}
                    onCheckedChange={(next) =>
                      setIds(
                        next
                          ? [...value.location_ids, location.id]
                          : value.location_ids.filter((x) => x !== location.id)
                      )
                    }
                  />
                  <Label htmlFor={id} className="flex-1 txt-compact-small">
                    {location.name}
                  </Label>
                  {disabled && (
                    <Text size="xsmall" className="text-ui-fg-subtle">
                      {t("users.branchAccess.notYourBranch")}
                    </Text>
                  )}
                </div>
              );
            })}
          </div>
          <Text size="small" className="border-t border-ui-border-base px-3 py-2 text-ui-fg-subtle">
            {t("users.branchAccess.count", {
              count: value.location_ids.length,
              total: stock_locations.length,
            })}
          </Text>
        </div>
      )}
    </div>
  );
};
