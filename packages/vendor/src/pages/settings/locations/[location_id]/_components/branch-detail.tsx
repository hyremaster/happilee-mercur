import { Badge, Button, Container, Heading, Tabs, Text, usePrompt } from "@medusajs/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";

import { SingleColumnPageSkeleton } from "@components/common/skeleton";

import { useBranchSlots, useBranches, useDeliveryFeatures } from "../../_lib/branch-api";
import { branchIssues, isStockOnly } from "../../_lib/branch-logic";
import { BranchStatusBadge, useBranchStatusText } from "../../_components/branch-status";
import { PauseBranchPrompt, usePauseBranch } from "../../_components/pause-branch-prompt";
import { BranchAreaTab } from "./branch-area-tab";
import { BranchDetailsTab } from "./branch-details-tab";
import { BranchOverviewTab } from "./branch-overview-tab";
import { BranchSlotsTab } from "./branch-slots-tab";

type DetailTab = "overview" | "area" | "slots" | "details";

/** One branch: today, where it delivers, its hours and slots, and its details. */
export const BranchDetail = ({ locationId }: { locationId: string }) => {
  const { t } = useTranslation();
  const prompt = usePrompt();
  const [params, setParams] = useSearchParams();
  const features = useDeliveryFeatures();
  const { data: branches, isPending } = useBranches();
  const branch = branches?.find((b) => b.id === locationId);
  const { data: slots } = useBranchSlots(locationId, features.slots);
  const [dirty, setDirty] = useState(false);
  const [pausing, setPausing] = useState(false);
  const { resume } = usePauseBranch();
  const status = useBranchStatusText();

  const tabs: DetailTab[] = ["overview", "area", ...(features.slots ? (["slots"] as const) : []), "details"];
  const tab = (tabs.find((x) => x === params.get("tab")) ?? "overview") as DetailTab;

  const switchTab = async (next: string) => {
    if (next === tab) return;
    if (dirty) {
      const ok = await prompt({
        title: t("branches.save.leaveTitle"),
        description: t("branches.save.leaveBody"),
        confirmText: t("branches.save.discard"),
        cancelText: t("branches.save.keep"),
      });
      if (!ok) return;
      setDirty(false);
    }
    setParams((p) => {
      p.set("tab", next);
      p.delete("include");
      return p;
    });
  };

  if (isPending) return <SingleColumnPageSkeleton sections={3} />;
  if (!branch) {
    return (
      <Container className="px-6 py-4">
        <Text size="small">{t("branches.detail.notFound")}</Text>
        <Link to="/settings/locations" className="txt-small text-ui-fg-interactive">
          {t("branches.detail.back")}
        </Link>
      </Container>
    );
  }

  const slotsOrNull = features.slots ? slots : null;
  const issues = branchIssues(branch, slotsOrNull);
  const badge = (x: DetailTab) => issues.some((i) => i.tab === x);
  const canPause = branch.is_active && !isStockOnly(branch);

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="p-0">
        <div className="flex flex-col gap-2 px-6 pt-4">
          <Link to="/settings/locations" className="txt-small text-ui-fg-subtle hover:text-ui-fg-base w-fit">
            ← {t("branches.detail.back")}
          </Link>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Heading>{branch.name}</Heading>
                <BranchStatusBadge branch={branch} slots={slotsOrNull} />
              </div>
              <Text size="small" className="text-ui-fg-subtle">
                {[branch.address?.address_1, branch.address?.city, branch.address?.postal_code].filter(Boolean).join(", ")}
                {" · "}
                {status(branch, slotsOrNull).sub}
              </Text>
            </div>
            <div className="flex flex-wrap gap-2">
              {canPause && (
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => (branch.orders_paused ? resume(branch) : setPausing(true))}
                  data-testid="branch-pause"
                >
                  {branch.orders_paused ? t("branches.pause.resumeOrders") : t("branches.pause.pauseOrders")}
                </Button>
              )}
              <Button size="small" variant="secondary" asChild>
                <Link to={`/inventory?location_id=${branch.id}`}>{t("branches.detail.viewStock")}</Link>
              </Button>
            </div>
          </div>
        </div>
        <Tabs value={tab} onValueChange={(v) => void switchTab(v)} className="mt-3">
          <Tabs.List className="px-6 pb-3">
            {tabs.map((x) => (
              <Tabs.Trigger key={x} value={x} data-testid={`branch-tab-${x}`}>
                {t(`branches.detail.tabs.${x}`)}
                {badge(x) && (
                  <Badge size="2xsmall" color="orange" className="ml-1.5">
                    !
                  </Badge>
                )}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs>
      </Container>

      {tab === "overview" && (
        <BranchOverviewTab branch={branch} slots={slotsOrNull} issues={issues} onGo={(x) => void switchTab(x)} />
      )}
      {tab === "area" && (
        <BranchAreaTab key={branch.id} branch={branch} include={params.get("include")} onDirtyChange={setDirty} />
      )}
      {tab === "slots" && features.slots && (
        <BranchSlotsTab key={branch.id} branch={branch} slots={slots} onDirtyChange={setDirty} />
      )}
      {tab === "details" && (
        <BranchDetailsTab key={branch.id} branch={branch} onDirtyChange={setDirty} onPause={() => setPausing(true)} />
      )}

      <PauseBranchPrompt branch={branch} open={pausing} onClose={() => setPausing(false)} />
    </div>
  );
};
