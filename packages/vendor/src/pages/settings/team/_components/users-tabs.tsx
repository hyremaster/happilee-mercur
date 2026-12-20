import { clx } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";

/** Users | Invites | Roles | Activity tabs at the top of Settings › Users. */
export const UsersTabs = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const section = /\/settings\/users\/(roles|invites|activity)/.exec(pathname)?.[1] ?? "users";
  const tabs = [
    { key: "users", to: "/settings/users", label: t("users.tabs.users") },
    { key: "invites", to: "/settings/users/invites", label: t("team.tabs.invites") },
    { key: "roles", to: "/settings/users/roles", label: t("users.tabs.roles") },
    { key: "activity", to: "/settings/users/activity", label: t("team.tabs.activity") },
  ];

  return (
    <nav aria-label={t("users.domain")} className="flex gap-x-1 border-b border-ui-border-base">
      {tabs.map((tab) => {
        const active = tab.key === section;
        return (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={active ? "page" : undefined}
            className={clx(
              "txt-compact-small-plus -mb-px border-b-2 px-3 py-2 transition-fg",
              active
                ? "border-ui-fg-base text-ui-fg-base"
                : "border-transparent text-ui-fg-subtle hover:text-ui-fg-base"
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
};
