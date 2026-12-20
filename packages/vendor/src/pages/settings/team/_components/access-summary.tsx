import { CheckMini, ExclamationCircle, XMarkMini } from "@medusajs/icons";
import { Text } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { useVendorPermissions } from "@hooks/api";
import { AreaLevel, summarizeAccess } from "@lib/role-summary";

const levelKey: Record<AreaLevel, string> = {
  none: "team.levels.none",
  view: "team.can.view",
  edit: "team.can.edit",
  full: "team.can.full",
  custom: "team.can.custom",
};

/**
 * "Can do" list for a role, in plain words: each area it reaches, sensitive
 * actions it allows, and what it can't open.
 */
export const AccessSummary = ({
  permissions,
  isOwner = false,
  title,
}: {
  permissions: string[];
  isOwner?: boolean;
  title?: string;
}) => {
  const { t } = useTranslation();
  const { areas = [] } = useVendorPermissions();
  if (!areas.length) {
    return null;
  }
  const summary = summarizeAccess(areas, permissions, isOwner);
  const none = summary.none;

  return (
    <div className="flex flex-col gap-y-1.5 rounded-lg border border-ui-border-base bg-ui-bg-subtle px-3 py-2.5">
      <Text size="small" weight="plus">
        {title ?? t("team.canDo")}
      </Text>
      {summary.everything ? (
        <Line icon={<CheckMini />} text={t("team.can.everything")} />
      ) : (
        <>
          {summary.areas.map((area) => (
            <Line
              key={area.label}
              icon={<CheckMini />}
              text={t(levelKey[area.level], { area: area.label.toLowerCase() })}
            />
          ))}
          {summary.actions.map((action) => (
            <Line key={action} tone="warning" icon={<ExclamationCircle />} text={action} />
          ))}
          {!summary.areas.length && (
            <Line tone="muted" icon={<XMarkMini />} text={t("team.can.nothing")} />
          )}
          {none.length > 0 && summary.areas.length > 0 && (
            <Line
              tone="muted"
              icon={<XMarkMini />}
              text={
                none.length > 4
                  ? t("team.can.noAccessMore", {
                      areas: none.slice(0, 4).map((a) => a.toLowerCase()).join(", "),
                      count: none.length - 4,
                    })
                  : t("team.can.noAccess", {
                      areas: none.map((a) => a.toLowerCase()).join(", "),
                    })
              }
            />
          )}
        </>
      )}
    </div>
  );
};

const Line = ({
  icon,
  text,
  tone = "base",
}: {
  icon: React.ReactNode;
  text: string;
  tone?: "base" | "warning" | "muted";
}) => (
  <div
    className={
      tone === "warning"
        ? "flex items-start gap-x-2 text-ui-tag-orange-text"
        : tone === "muted"
          ? "flex items-start gap-x-2 text-ui-fg-muted"
          : "flex items-start gap-x-2 text-ui-fg-base"
    }
  >
    <span aria-hidden className="mt-0.5 shrink-0">
      {icon}
    </span>
    <Text size="small" className="text-inherit">
      {text}
    </Text>
  </div>
);
