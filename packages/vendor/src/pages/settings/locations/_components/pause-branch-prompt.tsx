import { Button, Prompt, toast } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { useUpdateBranch } from "../_lib/branch-api";
import { DEFAULT_HOURS, DAY_KEYS, type Branch } from "../_lib/branch-logic";

/** Tomorrow at the branch's opening time (local), as an ISO string. */
export function tomorrowOpening(branch: Branch, now = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  const day = DAY_KEYS[d.getDay()];
  const open = branch.opening_hours ? branch.opening_hours[day]?.[0]?.open ?? DEFAULT_HOURS.open : DEFAULT_HOURS.open;
  const [h, m] = open.split(":").map(Number);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.toISOString();
}

/** Pause or resume new online orders at one branch. */
export const usePauseBranch = () => {
  const { t } = useTranslation();
  const update = useUpdateBranch();
  const pause = (branch: Branch, until: string | null) =>
    update.mutate(
      { id: branch.id, body: { orders_paused: true, orders_paused_until: until } },
      {
        onSuccess: () => toast.success(t("branches.pause.paused", { name: branch.name })),
        onError: (e: Error) => toast.error(e.message),
      }
    );
  const resume = (branch: Branch) =>
    update.mutate(
      { id: branch.id, body: { orders_paused: false } },
      {
        onSuccess: () => toast.success(t("branches.pause.resumed", { name: branch.name })),
        onError: (e: Error) => toast.error(e.message),
      }
    );
  return { pause, resume, isPending: update.isPending };
};

export const PauseBranchPrompt = ({
  branch,
  open,
  onClose,
}: {
  branch: Branch | null;
  open: boolean;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const { pause, isPending } = usePauseBranch();
  if (!branch) return null;
  const choose = (until: string | null) => {
    pause(branch, until);
    onClose();
  };
  return (
    <Prompt open={open} variant="confirmation">
      <Prompt.Content>
        <Prompt.Header>
          <Prompt.Title>{t("branches.pause.title", { name: branch.name })}</Prompt.Title>
          <Prompt.Description>{t("branches.pause.body")}</Prompt.Description>
        </Prompt.Header>
        <Prompt.Footer className="flex-wrap">
          <Prompt.Cancel onClick={onClose}>{t("actions.cancel")}</Prompt.Cancel>
          <Button
            size="small"
            variant="secondary"
            disabled={isPending}
            onClick={() => choose(new Date(Date.now() + 2 * 3600_000).toISOString())}
          >
            {t("branches.pause.twoHours")}
          </Button>
          <Button size="small" variant="secondary" disabled={isPending} onClick={() => choose(null)}>
            {t("branches.pause.untilResume")}
          </Button>
          <Prompt.Action disabled={isPending} onClick={() => choose(tomorrowOpening(branch))}>
            {t("branches.pause.tomorrow")}
          </Prompt.Action>
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  );
};
