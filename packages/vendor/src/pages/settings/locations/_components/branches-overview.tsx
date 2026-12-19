import { Badge, Button, Container, Heading, Tabs, Text } from "@medusajs/ui";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import {
  useAllBranchSlots,
  useBranches,
  useChargeRule,
  useCoverage,
  useDeliveryFeatures,
} from "../_lib/branch-api";
import {
  branchIssues,
  branchStatus,
  isStockOnly,
  todaySummary,
  type Branch,
} from "../_lib/branch-logic";
import { AddBranchDrawer } from "./add-branch-drawer";
import { BranchesTable } from "./branches-table";
import { CoverageTab } from "./coverage-tab";
import { DeliveryFeeTab } from "./delivery-fee-tab";
import { RequestedAreasTab } from "./requested-areas-tab";
import { Can } from "@components/common/can";

type ListTab = "branches" | "coverage" | "fee" | "requests";
const TABS: ListTab[] = ["branches", "coverage", "fee", "requests"];

/** Settings › Branches & delivery: every branch, where they deliver, and the fee. */
export const BranchesOverview = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const features = useDeliveryFeatures();
  const { data: branches = [], isPending } = useBranches();
  const slotsById = useAllBranchSlots(
    branches.map((b) => b.id),
    features.slots
  );
  const { data: coverage } = useCoverage();
  const { data: rule } = useChargeRule(features.fees);
  const [adding, setAdding] = useState(false);

  const tabs = TABS.filter((tab) => tab !== "fee" || features.fees);
  const tab = (tabs.find((x) => x === params.get("tab")) ?? "branches") as ListTab;
  const setTab = (next: string) =>
    setParams((p) => {
      p.set("tab", next);
      return p;
    });

  const slotsOf = (b: Branch) => (features.slots ? slotsById.get(b.id) : null);
  const openBranch = (id: string, branchTab?: string, include?: string) => {
    const qs = new URLSearchParams();
    if (branchTab) qs.set("tab", branchTab);
    if (include) qs.set("include", include);
    navigate(`/settings/locations/${id}${qs.size ? `?${qs}` : ""}`);
  };

  const issues = useMemo(
    () =>
      branches.flatMap((b) =>
        branchIssues(b, features.slots ? slotsById.get(b.id) : null).map((issue) => ({ branch: b, issue }))
      ),
    [branches, slotsById, features.slots]
  );

  const shopping = branches.filter((b) => b.is_active && !isStockOnly(b));
  const openCount = shopping.filter((b) => branchStatus(b, slotsOf(b)) === "open").length;
  const today = shopping
    .map((b) => todaySummary(slotsOf(b)))
    .reduce((acc, s) => ({ booked: acc.booked + (s?.booked ?? 0), capacity: acc.capacity + (s?.capacity ?? 0) }), {
      booked: 0,
      capacity: 0,
    });
  const covered = coverage?.pincodes.filter((p) => p.covered_by.length > 0).length ?? 0;
  const asked = coverage?.pincodes.filter((p) => p.requests > 0 && p.covered_by.length === 0).length ?? 0;

  const kpis = [
    { label: t("branches.kpi.open"), value: t("branches.kpi.ofTotal", { n: openCount, total: shopping.length }), sub: t("branches.kpi.openSub") },
    ...(features.slots
      ? [{ label: t("branches.kpi.booked"), value: t("branches.kpi.ofTotal", { n: today.booked, total: today.capacity }), sub: t("branches.kpi.bookedSub") }]
      : []),
    { label: t("branches.kpi.pincodes"), value: String(covered), sub: asked ? t("branches.kpi.asked", { count: asked }) : t("branches.kpi.pincodesSub") },
    ...(features.fees
      ? [
          {
            label: t("branches.kpi.fee"),
            value: rule?.is_active ? `₹${rule.base_amount}` : t("branches.kpi.feeFree"),
            sub:
              rule?.is_active && rule.free_above_subtotal !== null
                ? t("branches.kpi.feeFreeAbove", { amount: rule.free_above_subtotal })
                : t("branches.kpi.feeSub"),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="p-0">
        <div className="flex flex-wrap items-start justify-between gap-3 px-6 py-4">
          <div>
            <Heading>{t("branches.title")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("branches.subtitle")}
            </Text>
          </div>
          <Can permission="location:create">
            <Button size="small" onClick={() => setAdding(true)} data-testid="branches-add">
              {t("branches.add.button")}
            </Button>
          </Can>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3 px-6 pb-4">
          {kpis.map((k) => (
            <div key={k.label} className="bg-ui-bg-subtle rounded-lg px-4 py-3">
              <Text size="xsmall" className="text-ui-fg-subtle">
                {k.label}
              </Text>
              <Text size="xlarge" weight="plus">
                {isPending ? "–" : k.value}
              </Text>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {k.sub}
              </Text>
            </div>
          ))}
        </div>
      </Container>

      {issues.length > 0 && (
        <Container className="divide-y p-0" data-testid="branches-attention">
          <div className="flex items-center gap-2 px-6 py-3">
            <Heading level="h2">{t("branches.attention.title")}</Heading>
            <Badge size="2xsmall" color="orange">
              {issues.length}
            </Badge>
          </div>
          {issues.map(({ branch, issue }) => (
            <div key={`${branch.id}-${issue.kind}`} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3">
              <div className="min-w-0">
                <Text size="small" weight="plus">
                  {branch.name} · {t(`branches.issues.${issue.kind}.title`)}
                </Text>
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {t(`branches.issues.${issue.kind}.why`)}
                </Text>
              </div>
              <Button size="small" variant="secondary" onClick={() => openBranch(branch.id, issue.tab)}>
                {t(`branches.issues.${issue.kind}.action`)}
              </Button>
            </div>
          ))}
        </Container>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <Tabs.List>
          {tabs.map((x) => (
            <Tabs.Trigger key={x} value={x} data-testid={`branches-tab-${x}`}>
              {t(`branches.tabs.${x}`)}
              {x === "requests" && asked > 0 && (
                <Badge size="2xsmall" color="orange" className="ml-1.5">
                  {asked}
                </Badge>
              )}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <div className="mt-3">
          <Tabs.Content value="branches">
            <BranchesTable branches={branches} slotsOf={slotsOf} coverage={coverage} isPending={isPending} onOpen={openBranch} />
          </Tabs.Content>
          <Tabs.Content value="coverage">
            <CoverageTab branches={branches} coverage={coverage} onOpen={openBranch} />
          </Tabs.Content>
          {features.fees && (
            <Tabs.Content value="fee">
              <DeliveryFeeTab rule={rule ?? null} />
            </Tabs.Content>
          )}
          <Tabs.Content value="requests">
            <RequestedAreasTab branches={branches} coverage={coverage} onOpen={openBranch} />
          </Tabs.Content>
        </div>
      </Tabs>

      <AddBranchDrawer
        open={adding}
        onOpenChange={setAdding}
        branches={branches}
        onCreated={(id) => openBranch(id, "area")}
      />
    </div>
  );
};
