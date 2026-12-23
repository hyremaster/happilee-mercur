import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRightOnBox, Buildings, PencilSquare, Tag, Trash } from "@medusajs/icons";
import { Button, Container, Heading, Input, Switch, Text, toast, usePrompt } from "@medusajs/ui";
import type { InventoryBranchDetail, InventoryOverviewDetail } from "@mercurjs/types";

import { ActionMenu } from "@components/common/action-menu";
import { useDeleteInventoryItem } from "@hooks/api/inventory";
import { useVendorAccess } from "@hooks/api/roles";

import { ProductThumb } from "../../../../products/_components/workspace/product-thumb";
import { shortBranchNames, stockTone } from "../../../../products/_lib/readiness";
import { useBranchSwitch, useInventoryOverviewDetail, useShelfCount } from "../../../_lib/overview-api";

const TONE = { red: "text-ui-fg-error", orange: "text-ui-tag-orange-text", neutral: "" } as const;

/** One item: totals, stock and the on-sale switch at each branch, and orders holding stock. */
export const InventoryItemWorkspace = ({ id }: { id: string }) => {
  const { t } = useTranslation();
  const { data: item, isError, error } = useInventoryOverviewDetail(id);

  if (isError) throw error;
  if (!item) {
    return (
      <Container className="p-6">
        <Text size="small" className="text-ui-fg-subtle">{t("inventoryWorkspace.loading")}</Text>
      </Container>
    );
  }
  return (
    <div className="flex flex-col gap-y-3" data-testid="inventory-item-workspace">
      <ItemHeader item={item} />
      <ByBranch item={item} />
      <HeldOrders item={item} />
    </div>
  );
};

const ItemHeader = ({ item }: { item: InventoryOverviewDetail }) => {
  const { t } = useTranslation();
  const out = item.available_total === 0;
  const listed = item.product ? t(item.product.is_live ? "productWorkspace.onStore" : "productWorkspace.notOnStore") : null;
  return (
    <Container className="flex flex-col gap-y-4 p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-x-4">
          <ProductThumb row={item} size="small" />
          <div className="min-w-0">
            <Heading className="break-words">{item.title}</Heading>
            <Text size="small" className="text-ui-fg-subtle">{[item.sku, listed].filter(Boolean).join(" · ")}</Text>
          </div>
        </div>
        <ItemActions item={item} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Total label={t("productWorkspace.stockTab.shelf")} value={item.stocked_total} className="bg-ui-bg-subtle" />
        <Total label={t("productWorkspace.stockTab.held")} value={item.reserved_total} className="bg-ui-bg-subtle" />
        <Total
          label={t("productWorkspace.stockTab.canSell")}
          value={item.available_total}
          className={out ? "bg-ui-tag-red-bg text-ui-tag-red-text" : "bg-ui-tag-green-bg text-ui-tag-green-text"}
        />
      </div>
    </Container>
  );
};

const Total = ({ label, value, className }: { label: string; value: number; className: string }) => (
  <div className={`rounded-md px-3 py-2 ${className}`}>
    <Text size="xsmall">{label}</Text>
    <Text size="large" weight="plus">{value}</Text>
  </div>
);

const ItemActions = ({ item }: { item: InventoryOverviewDetail }) => {
  const { t } = useTranslation();
  const { access, can } = useVendorAccess();
  const prompt = usePrompt();
  const navigate = useNavigate();
  const { mutateAsync } = useDeleteInventoryItem(item.id);
  // Adding or removing branches needs access to all of them.
  const allBranches = access?.location_access !== "selected" || access.is_owner;

  const remove = async () => {
    const confirmed = await prompt({
      title: t("general.areYouSure"),
      description: t("inventory.deleteWarning"),
      confirmText: t("actions.delete"),
      cancelText: t("actions.cancel"),
    });
    if (!confirmed) return;
    try {
      await mutateAsync();
      navigate("/inventory", { replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const edit = can("inventory:update")
    ? [
        { icon: <PencilSquare />, label: t("inventory.editItemDetails"), to: "edit" },
        { icon: <Tag />, label: t("inventoryWorkspace.editAttributes"), to: "attributes" },
        ...(allBranches ? [{ icon: <Buildings />, label: t("inventoryWorkspace.manageBranches"), to: "locations" }] : []),
      ]
    : [];
  const open = item.product && can("product:read")
    ? [{ icon: <ArrowUpRightOnBox />, label: t("inventoryWorkspace.openProduct"), to: `/products/${item.product.id}` }]
    : [];
  const danger = can("inventory:delete") ? [{ icon: <Trash />, label: t("actions.delete"), onClick: () => void remove() }] : [];
  const groups = [open, edit, danger].filter((actions) => actions.length > 0).map((actions) => ({ actions }));
  return groups.length ? <ActionMenu groups={groups} /> : null;
};

const ByBranch = ({ item }: { item: InventoryOverviewDetail }) => {
  const { t } = useTranslation();
  const { can } = useVendorAccess();
  const names = shortBranchNames(item.branches.map((b) => b.name));
  const branches = item.branches.map((b, i) => ({ ...b, short: names[i]! }));
  const kept = branches.filter((b) => b.is_kept);
  const missing = branches.filter((b) => !b.is_kept);
  const synced = kept.some((b) => b.is_synced);
  const switchedOff = kept.filter((b) => !b.is_available && b.available > 0);
  const canSwitch = !!item.product && can("product:update");
  return (
    <Container className="flex flex-col gap-y-3 p-0">
      <div className="px-6 pt-4">
        <Heading level="h2">{t("inventoryWorkspace.byBranch")}</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {t(synced ? "inventoryWorkspace.syncedNote" : "inventoryWorkspace.manualNote")}
        </Text>
        {!item.is_available && (
          <Text size="small" className="text-ui-tag-orange-text">{t("inventoryWorkspace.offEverywhere")}</Text>
        )}
        {item.is_available && switchedOff.length > 0 && (
          <Text size="small" className="text-ui-tag-orange-text">
            {t("inventoryWorkspace.offAt", { names: switchedOff.map((b) => b.short).join(", ") })}
          </Text>
        )}
      </div>
      {kept.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="bg-ui-bg-subtle text-ui-fg-subtle txt-compact-small text-left align-bottom">
                <th scope="col" className="w-[36%] px-6 max-md:!pr-2 py-2 font-normal">{t("productWorkspace.stockTab.branch")}</th>
                <th scope="col" className="w-[24%] px-2 py-2 text-right font-normal">{t("productWorkspace.stockTab.shelf")}</th>
                <th scope="col" className="w-[12%] px-2 py-2 text-right font-normal">{t("productWorkspace.stockCell.held")}</th>
                <th scope="col" className="w-[14%] px-2 py-2 text-right font-normal">{t("productWorkspace.stockTab.canSell")}</th>
                <th scope="col" className="w-[14%] px-6 py-2 text-right font-normal max-md:!pl-2">{t("inventoryWorkspace.onSale")}</th>
              </tr>
            </thead>
            <tbody>
              {kept.map((branch) => (
                <BranchRow key={branch.location_id} item={item} branch={branch} name={branch.short} canSwitch={canSwitch} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Text size="small" className="text-ui-fg-subtle px-6 pb-4 empty:hidden">
        {missing.length > 0 && t("inventoryWorkspace.notKept", { count: missing.length, names: missing.map((b) => b.short).join(", ") })}
      </Text>
    </Container>
  );
};

const BranchRow = ({ item, branch, name, canSwitch }: { item: InventoryOverviewDetail; branch: InventoryBranchDetail; name: string; canSwitch: boolean }) => {
  const { t } = useTranslation();
  const { can } = useVendorAccess();
  const branchSwitch = useBranchSwitch(item.id);

  const toggle = async (on: boolean) => {
    try {
      await branchSwitch.mutateAsync({ product_id: item.product!.id, variant_ids: item.variant_ids, location_id: branch.location_id, is_available: on });
      toast.success(t(on ? "inventoryWorkspace.toast.on" : "inventoryWorkspace.toast.off", { branch: name }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const cell = "border-ui-border-base txt-small border-t py-2.5 text-right";
  return (
    <tr data-testid={`inventory-branch-${branch.location_id}`}>
      <th scope="row" className="border-ui-border-base txt-small border-t px-6 py-2.5 text-left font-normal max-md:!pr-2">{name}</th>
      <td className={`${cell} px-2`}>
        {!branch.is_synced && can("inventory:update") ? (
          // A new saved count replaces the draft.
          <ShelfCount key={branch.stocked} item={item} branch={branch} name={name} />
        ) : (
          branch.stocked
        )}
      </td>
      <td className={`${cell} text-ui-fg-subtle px-2`}>{branch.reserved || "—"}</td>
      <td className={`${cell} px-2 ${branch.is_available ? `font-medium ${TONE[stockTone(branch)]}` : "text-ui-fg-muted"}`}>{branch.available}</td>
      <td className={`${cell} px-6 max-md:!pl-2`}>
        <Switch
          size="small"
          checked={branch.is_available}
          disabled={!canSwitch || branchSwitch.isPending}
          onCheckedChange={(on) => void toggle(on)}
          aria-label={t("inventoryWorkspace.onSaleAt", { branch: name })}
        />
      </td>
    </tr>
  );
};

/** The shelf count of a branch the POS doesn't set: type a number, then save. */
const ShelfCount = ({ item, branch, name }: { item: InventoryOverviewDetail; branch: InventoryBranchDetail; name: string }) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(String(branch.stocked));
  const shelfCount = useShelfCount(item.id);
  const value = Number(draft);
  const changed = draft.trim() !== "" && value !== branch.stocked;
  const valid = Number.isFinite(value) && value >= branch.reserved;

  const save = async () => {
    if (!changed || !valid) return;
    try {
      await shelfCount.mutateAsync({ location_id: branch.location_id, stocked_quantity: value });
      toast.success(t("inventoryWorkspace.toast.counted", { branch: name, count: value }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <form
      className="flex flex-col items-end gap-y-1"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <span className="flex items-center justify-end gap-x-2">
        {changed && (
          <Button size="small" type="submit" variant="secondary" disabled={!valid} isLoading={shelfCount.isPending}>
            {t("actions.save")}
          </Button>
        )}
        <span className="w-20">
          <Input
            size="small"
            type="number"
            min={branch.reserved}
            step="any"
            className="text-right"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={t("inventoryWorkspace.countAt", { branch: name })}
          />
        </span>
      </span>
      {changed && !valid && (
        <Text size="xsmall" className="text-ui-fg-error">{t("inventoryWorkspace.belowHeld", { count: branch.reserved })}</Text>
      )}
    </form>
  );
};

const HeldOrders = ({ item }: { item: InventoryOverviewDetail }) => {
  const { t } = useTranslation();
  const { can } = useVendorAccess();
  const branchName = new Map(item.branches.map((b) => [b.location_id, b.name]));
  return (
    <Container className="flex flex-col gap-y-1 px-6 py-4">
      <Heading level="h2">{t("productWorkspace.stockTab.held")}</Heading>
      {item.held_orders.length === 0 ? (
        <Text size="small" className="text-ui-fg-subtle">{t("inventoryWorkspace.noHeld")}</Text>
      ) : (
        <ul className="mt-2">
          {item.held_orders.map((held) => {
            const label = held.order_id
              ? t("inventoryWorkspace.order", { number: held.display_id ?? "" })
              : held.description || t("inventoryWorkspace.heldByHand");
            return (
              <li key={held.id} className="border-ui-border-base txt-small flex justify-between gap-x-3 border-t py-2.5">
                <span className="min-w-0">
                  {held.order_id && can("order:read") ? (
                    <Link to={`/orders/${held.order_id}`} className="text-ui-fg-interactive font-medium">{label}</Link>
                  ) : (
                    <span className="font-medium">{label}</span>
                  )}{" "}
                  <span className="text-ui-fg-subtle">{branchName.get(held.location_id)}</span>
                </span>
                <span className="whitespace-nowrap">{t("inventoryWorkspace.units", { count: held.quantity })}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Container>
  );
};
