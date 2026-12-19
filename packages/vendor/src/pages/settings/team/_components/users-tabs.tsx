import { clx } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";

/** Users | Roles tabs at the top of Settings › Users. */
export const UsersTabs = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const onRoles = /\/settings\/users\/roles/.test(pathname);

  const tabs = [
    { to: "/settings/users", label: t("users.tabs.users"), active: !onRoles },
    { to: "/settings/users/roles", label: t("users.tabs.roles"), active: onRoles },
  ];

  return (
    <nav aria-label={t("users.domain")} className="flex gap-x-1 border-b border-ui-border-base">
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          aria-current={tab.active ? "page" : undefined}
          className={clx(
            "txt-compact-small-plus -mb-px border-b-2 px-3 py-2 transition-fg",
            tab.active
              ? "border-ui-fg-base text-ui-fg-base"
              : "border-transparent text-ui-fg-subtle hover:text-ui-fg-base"
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
};
