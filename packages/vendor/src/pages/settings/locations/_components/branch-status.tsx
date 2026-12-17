import { StatusBadge } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import {
  branchStatus,
  closesToday,
  formatClock,
  type Branch,
  type BranchSlots,
  type BranchStatusKind,
} from "../_lib/branch-logic";

const COLOR: Record<BranchStatusKind, "green" | "orange" | "red" | "grey"> = {
  open: "green",
  paused: "orange",
  noArea: "red",
  noSlots: "red",
  stockOnly: "grey",
  off: "grey",
};

/** "Thu 8:00 AM" style for a pause end time. */
export const formatPauseEnd = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

/** A branch's status as a badge label and a one-line explanation. */
export const useBranchStatusText = () => {
  const { t } = useTranslation();
  return (b: Branch, slots: BranchSlots | null | undefined) => {
    const kind = branchStatus(b, slots);
    const close = closesToday(b.opening_hours);
    const sub =
      kind === "open"
        ? close
          ? t("branches.status.openSub", { time: formatClock(close) })
          : t("branches.status.closedToday")
        : kind === "paused"
          ? b.orders_paused_until
            ? t("branches.status.pausedUntil", { time: formatPauseEnd(b.orders_paused_until) })
            : t("branches.status.pausedOpen")
          : t(`branches.status.${kind}Sub`);
    return { kind, label: t(`branches.status.${kind}`), sub, color: COLOR[kind] };
  };
};

export const BranchStatusBadge = ({
  branch,
  slots,
  withSub = false,
}: {
  branch: Branch;
  slots: BranchSlots | null | undefined;
  withSub?: boolean;
}) => {
  const status = useBranchStatusText()(branch, slots);
  return (
    <div className="flex flex-col items-start gap-y-0.5">
      <StatusBadge color={status.color}>{status.label}</StatusBadge>
      {withSub && <span className="txt-compact-xsmall text-ui-fg-subtle">{status.sub}</span>}
    </div>
  );
};
