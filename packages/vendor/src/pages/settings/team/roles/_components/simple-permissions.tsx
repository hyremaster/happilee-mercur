import { Badge, Text, clx } from "@medusajs/ui";
import { VendorPermissionArea, VendorPermissionGroup } from "@mercurjs/types";
import { useTranslation } from "react-i18next";

import { AreaLevel, areaLevel, keysForLevel, menuPreview } from "@lib/role-summary";

const LEVELS: Exclude<AreaLevel, "custom">[] = ["none", "view", "edit", "full"];

/**
 * One row per area with No access / View / Edit / Full. Sensitive one-off
 * actions (refund, cancel, …) come with Full, or one by one in Detailed.
 */
export const SimplePermissions = ({
  areas,
  groups,
  perms,
  readOnly,
  disabled,
  onSetArea,
}: {
  areas: VendorPermissionArea[];
  groups: VendorPermissionGroup[];
  perms: Set<string>;
  readOnly: boolean;
  disabled: (key: string) => boolean;
  onSetArea: (area: VendorPermissionArea, keys: string[]) => void;
}) => {
  const { t } = useTranslation();

  return (
    <div className="overflow-hidden rounded-lg border border-ui-border-base">
      <table className="w-full table-fixed border-separate border-spacing-0 text-left">
        <thead>
          <tr className="bg-ui-bg-subtle">
            <th scope="col" className="w-[40%] px-4 py-2 txt-compact-small-plus text-ui-fg-subtle">
              {t("roles.form.area")}
            </th>
            {LEVELS.map((level) => (
              <th
                key={level}
                scope="col"
                className="w-[15%] px-2 py-2 text-center txt-compact-small-plus text-ui-fg-subtle"
              >
                {t(`team.levels.${level}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) =>
            areas
              .filter((area) => area.group === group)
              .map((area, index) => {
                const current = areaLevel(area, perms);
                return (
                  <tr key={area.resource}>
                    <th
                      scope="row"
                      className={clx(
                        "border-t border-ui-border-base px-4 py-2 text-left font-normal",
                        index === 0 && "border-t-ui-border-strong"
                      )}
                    >
                      <div className="flex items-center gap-x-2">
                        <Text size="small" weight="plus">
                          {area.label}
                        </Text>
                        {current === "custom" && (
                          <Badge size="2xsmall" color="purple">
                            {t("team.levels.custom")}
                          </Badge>
                        )}
                      </div>
                      {index === 0 && (
                        <Text size="xsmall" className="text-ui-fg-muted">
                          {t(`roles.groups.${group}`)}
                        </Text>
                      )}
                    </th>
                    {LEVELS.map((level) => {
                      const keys = keysForLevel(area, level);
                      const blocked = readOnly || keys.some((key) => disabled(key));
                      const on = current === level;
                      return (
                        <td key={level} className="border-t border-ui-border-base px-2 py-2 text-center">
                          <input
                            type="radio"
                            name={`level-${area.resource}`}
                            checked={on}
                            aria-label={`${area.label}: ${t(`team.levels.${level}`)}`}
                            disabled={blocked && !on}
                            title={blocked && !on && !readOnly ? t("roles.form.lacking") : undefined}
                            onChange={() => onSetArea(area, keys)}
                            className="size-4 cursor-pointer accent-ui-fg-base disabled:cursor-not-allowed disabled:opacity-40"
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })
          )}
        </tbody>
      </table>
    </div>
  );
};

/** Which main menu entries someone with these permissions sees. */
export const MenuPreview = ({ permissions }: { permissions: string[] }) => {
  const { t } = useTranslation();
  const items = menuPreview(permissions);
  return (
    <div className="flex flex-col gap-y-2 rounded-lg border border-ui-border-base bg-ui-bg-subtle px-4 py-3">
      <Text size="small" weight="plus">
        {t("team.menuPreview")}
      </Text>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <Badge key={item.to} size="2xsmall" color={item.visible ? "green" : "grey"}>
            <span className={item.visible ? undefined : "line-through"}>{t(item.labelKey)}</span>
          </Badge>
        ))}
      </div>
    </div>
  );
};
