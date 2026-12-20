import { useMemo, useState } from "react";

import { ChevronDownMini } from "@medusajs/icons";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Heading,
  Input,
  Label,
  Select,
  Text,
  clx,
  toast,
} from "@medusajs/ui";
import {
  VendorPermissionArea,
  VendorPermissionGroup,
  vendorPermissionKey,
} from "@mercurjs/types";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { RouteFocusModal, useRouteModal } from "@components/modals";
import { MenuPreview, SimplePermissions } from "./simple-permissions";
import {
  useCreateRole,
  useUpdateRole,
  useVendorAccess,
  useVendorPermissions,
  useVendorRoles,
  VendorRole,
} from "@hooks/api";

const GROUP_ORDER: VendorPermissionGroup[] = [
  VendorPermissionGroup.ORDERS,
  VendorPermissionGroup.CATALOGUE,
  VendorPermissionGroup.CUSTOMERS,
  VendorPermissionGroup.MARKETING,
  VendorPermissionGroup.SETTINGS,
];

const CORE_COLUMNS = [
  { operation: "read", labelKey: "roles.form.view" },
  { operation: "create", labelKey: "roles.form.createAction" },
  { operation: "update", labelKey: "roles.form.editAction" },
  { operation: "delete", labelKey: "roles.form.deleteAction" },
] as const;

const areaKeys = (area: VendorPermissionArea) => [
  ...area.operations.map((op) => vendorPermissionKey(area.resource, op)),
  ...(area.extras ?? []).map((extra) => vendorPermissionKey(area.resource, extra.operation)),
];

type Props =
  | { mode: "create"; fromRole?: VendorRole }
  | { mode: "edit"; role: VendorRole };

export const RoleEditor = (props: Props) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { handleSuccess } = useRouteModal();
  const { areas = [], unavailable = [], total = 0 } = useVendorPermissions();
  const { roles = [] } = useVendorRoles();
  const { access, can } = useVendorAccess();

  const role = props.mode === "edit" ? props.role : undefined;
  const source = props.mode === "create" ? props.fromRole : props.role;
  const readOnly = !!role && (role.is_system || !role.editable);
  const isOwner = !!access?.is_owner;

  const [name, setName] = useState(
    props.mode === "edit"
      ? props.role.name
      : props.fromRole
        ? t("roles.form.copyName", { name: props.fromRole.name })
        : ""
  );
  const [description, setDescription] = useState(source?.description ?? "");
  const [from, setFrom] = useState(props.mode === "create" ? props.fromRole?.id ?? "blank" : "");
  const [perms, setPerms] = useState<Set<string>>(
    () =>
      new Set(
        (source?.permissions ?? []).filter(
          (key) => props.mode === "edit" || isOwner || can(key)
        )
      )
  );
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"simple" | "detailed">("simple");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const create = useCreateRole();
  const update = useUpdateRole(role?.id ?? "");

  const disabled = (key: string) => readOnly || (!isOwner && !can(key));

  const toggle = (area: VendorPermissionArea, key: string) => {
    if (disabled(key)) return;
    const readKey = vendorPermissionKey(area.resource, "read");
    const next = new Set(perms);
    if (next.has(key)) {
      if (key === readKey && areaKeys(area).some((k) => k !== readKey && next.has(k))) return;
      next.delete(key);
    } else {
      next.add(key);
      if (area.operations.includes("read")) next.add(readKey);
    }
    setPerms(next);
    setError(null);
  };

  /** Simple view: give an area exactly these keys, keeping keys the user can't change. */
  const setArea = (area: VendorPermissionArea, keys: string[]) => {
    const next = new Set(perms);
    areaKeys(area)
      .filter((key) => !disabled(key))
      .forEach((key) => next.delete(key));
    keys.filter((key) => !disabled(key)).forEach((key) => next.add(key));
    setPerms(next);
    setError(null);
  };

  const setMany = (keys: string[], on: boolean) => {
    const next = new Set(perms);
    keys.filter((key) => !disabled(key)).forEach((key) => (on ? next.add(key) : next.delete(key)));
    setPerms(next);
    setError(null);
  };

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GROUP_ORDER.map((group) => {
      const all = areas.filter((area) => area.group === group);
      const shown = all.filter(
        (area) =>
          !q ||
          `${area.label} ${t(`roles.groups.${group}`)} ${(area.extras ?? []).map((e) => e.label).join(" ")}`
            .toLowerCase()
            .includes(q)
      );
      return { group, all, shown };
    }).filter((entry) => entry.shown.length > 0);
  }, [areas, search, t]);

  const selectedCount = areas.reduce(
    (sum, area) => sum + areaKeys(area).filter((key) => perms.has(key)).length,
    0
  );

  const save = async () => {
    if (!name.trim()) {
      setError(t("roles.form.nameRequired"));
      return;
    }
    if (!selectedCount) {
      setError(t("roles.form.permissionsRequired"));
      return;
    }
    const body = { name: name.trim(), description: description.trim() || null, permissions: Array.from(perms) };
    try {
      if (props.mode === "create") {
        await create.mutateAsync(body);
        toast.success(t("roles.toast.created", { name: body.name }));
      } else {
        await update.mutateAsync(body);
        toast.success(t("roles.toast.saved"));
      }
      handleSuccess();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const title =
    props.mode === "create" ? t("roles.create") : readOnly ? props.role.name : t("roles.edit");

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <RouteFocusModal.Header />
      <RouteFocusModal.Body className="flex flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-y-6 px-4 py-10">
          <div>
            <Heading>{title}</Heading>
            {role && (
              <Text size="small" className="text-ui-fg-subtle">
                {t(role.is_system ? "roles.builtIn" : "roles.custom")} ·{" "}
                {t("roles.permissionCount", { count: role.permissions.length, total })}
              </Text>
            )}
          </div>

          {readOnly && (
            <Alert variant="info" className="flex items-center justify-between gap-x-4">
              <span>{role?.is_system ? t("roles.form.readOnlySystem") : t("roles.form.readOnlyLacking")}</span>
              {role?.assignable && can("seller_member:create") && (
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => navigate(`../create?from=${role.id}`)}
                >
                  {t("roles.form.duplicateToEdit")}
                </Button>
              )}
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="role-name" weight="plus">
                {t("roles.form.name")}
              </Label>
              <Input
                id="role-name"
                value={name}
                disabled={readOnly}
                placeholder={t("roles.form.namePlaceholder")}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="role-description" weight="plus">
                {t("roles.form.description")}
              </Label>
              <Input
                id="role-description"
                value={description}
                disabled={readOnly}
                placeholder={t("roles.form.descriptionPlaceholder")}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          {props.mode === "create" && (
            <div className="flex max-w-sm flex-col gap-y-2">
              <Label weight="plus">{t("roles.form.startFrom")}</Label>
              <Select
                value={from}
                onValueChange={(value) => {
                  setFrom(value);
                  const picked = roles.find((r) => r.id === value);
                  setPerms(new Set((picked?.permissions ?? []).filter((key) => isOwner || can(key))));
                }}
              >
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="blank">{t("roles.form.blank")}</Select.Item>
                  {roles.map((r) => (
                    <Select.Item key={r.id} value={r.id} disabled={!r.assignable}>
                      {r.name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              aria-label={t("team.editorView")}
              className="inline-flex rounded-md bg-ui-bg-subtle p-0.5 shadow-borders-base"
            >
              {(["simple", "detailed"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={view === option}
                  onClick={() => setView(option)}
                  className={clx(
                    "rounded px-3 py-1 txt-compact-small-plus outline-none focus-visible:shadow-borders-focus",
                    view === option ? "bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest" : "text-ui-fg-subtle"
                  )}
                >
                  {t(`team.view.${option}`)}
                </button>
              ))}
            </div>
            <Text size="small" className="text-ui-fg-subtle">
              {t(view === "simple" ? "team.view.simpleHint" : "team.view.detailedHint")}
            </Text>
          </div>

          {view === "simple" && (
            <>
              <SimplePermissions
                areas={areas}
                groups={GROUP_ORDER}
                perms={perms}
                readOnly={readOnly}
                disabled={disabled}
                onSetArea={setArea}
              />
              <MenuPreview permissions={[...perms]} />
            </>
          )}

          {view === "detailed" && (
          <>
          <div className="sticky top-0 z-[1] flex flex-wrap items-center justify-between gap-3 border-b border-ui-border-base bg-ui-bg-base py-2">
            <div className="w-full sm:w-80">
              <Input
                type="search"
                size="small"
                aria-label={t("general.search")}
                placeholder={t("roles.form.searchPlaceholder")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-x-2">
              <Text size="small" weight="plus">
                {t("roles.form.selected", { count: selectedCount, total })}
              </Text>
              <Button size="small" variant="transparent" onClick={() => setClosed(new Set())}>
                {t("roles.form.expandAll")}
              </Button>
              <Button
                size="small"
                variant="transparent"
                onClick={() => setClosed(new Set(GROUP_ORDER))}
              >
                {t("roles.form.collapseAll")}
              </Button>
            </div>
          </div>

          {groups.map(({ group, all, shown }) => {
            const groupKeys = all.flatMap(areaKeys);
            const allowed = groupKeys.filter((key) => !disabled(key));
            const allOn = allowed.length > 0 && allowed.every((key) => perms.has(key));
            const open = !!search.trim() || !closed.has(group);
            return (
              <section key={group} className="overflow-hidden rounded-lg border border-ui-border-base">
                <div className="flex items-center justify-between bg-ui-bg-subtle px-2 py-1.5">
                  <button
                    type="button"
                    aria-expanded={open}
                    className="flex items-center gap-x-2 rounded-md px-2 py-1 outline-none focus-visible:shadow-borders-focus"
                    onClick={() => {
                      const next = new Set(closed);
                      if (open) next.add(group);
                      else next.delete(group);
                      setClosed(next);
                    }}
                  >
                    <ChevronDownMini className={clx("transition-transform", !open && "-rotate-90")} />
                    <Text size="small" weight="plus">
                      {t(`roles.groups.${group}`)}
                    </Text>
                    <Text size="small" className="text-ui-fg-subtle">
                      {groupKeys.filter((key) => perms.has(key)).length} / {groupKeys.length}
                    </Text>
                  </button>
                  <Button
                    size="small"
                    variant="transparent"
                    disabled={readOnly || !allowed.length}
                    onClick={() => setMany(allowed, !allOn)}
                  >
                    {allOn ? t("roles.form.clearAll") : t("roles.form.selectAll")}
                  </Button>
                </div>
                {open && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[880px] border-collapse txt-compact-small">
                      <thead>
                        <tr className="border-b border-ui-border-base text-left text-ui-fg-subtle">
                          <th scope="col" className="w-[30%] px-4 py-2 font-normal">
                            {t("roles.form.area")}
                          </th>
                          {CORE_COLUMNS.map((column) => (
                            <th key={column.operation} scope="col" className="w-[8%] px-2 py-2 text-center font-normal">
                              {t(column.labelKey)}
                            </th>
                          ))}
                          <th scope="col" className="px-2 py-2 font-normal">
                            {t("roles.form.more")}
                          </th>
                          <th scope="col" className="w-[9%] px-4 py-2 text-center font-normal">
                            {t("roles.form.full")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {shown.map((area) => {
                          const keys = areaKeys(area);
                          const readKey = vendorPermissionKey(area.resource, "read");
                          const othersOn = keys.some((k) => k !== readKey && perms.has(k));
                          const allowedArea = keys.filter((k) => !disabled(k));
                          const fullOn = keys.every((k) => perms.has(k));
                          return (
                            <tr key={area.resource} className="border-b border-ui-border-base last:border-b-0">
                              <th scope="row" className="px-4 py-2 text-left font-normal">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="txt-compact-small-plus">{area.label}</span>
                                  {area.sensitive && (
                                    <Badge size="2xsmall" color="orange">
                                      {area.sensitive}
                                    </Badge>
                                  )}
                                </div>
                                {area.description && (
                                  <Text size="xsmall" className="text-ui-fg-subtle">
                                    {area.description}
                                  </Text>
                                )}
                              </th>
                              {CORE_COLUMNS.map((column) => {
                                const key = vendorPermissionKey(area.resource, column.operation);
                                if (!area.operations.includes(column.operation)) {
                                  return (
                                    <td key={column.operation} className="px-2 py-2 text-center text-ui-fg-muted">
                                      <span title={t("roles.form.notAvailable")}>–</span>
                                    </td>
                                  );
                                }
                                const lockedRead = column.operation === "read" && perms.has(key) && othersOn;
                                return (
                                  <td key={column.operation} className="px-2 py-2 text-center">
                                    <span
                                      className="inline-flex"
                                      title={
                                        lockedRead
                                          ? t("roles.form.impliedTip")
                                          : disabled(key) && !readOnly
                                            ? t("roles.form.lacking")
                                            : undefined
                                      }
                                    >
                                      <Checkbox
                                        aria-label={`${area.label}: ${t(column.labelKey)}`}
                                        checked={perms.has(key)}
                                        disabled={disabled(key) || lockedRead}
                                        onCheckedChange={() => toggle(area, key)}
                                      />
                                    </span>
                                  </td>
                                );
                              })}
                              <td className="px-2 py-2">
                                <div className="flex flex-wrap gap-1.5">
                                  {(area.extras ?? []).length === 0 && <span className="text-ui-fg-muted">–</span>}
                                  {(area.extras ?? []).map((extra) => {
                                    const key = vendorPermissionKey(area.resource, extra.operation);
                                    const id = `perm-${key}`;
                                    return (
                                      <span
                                        key={key}
                                        title={disabled(key) && !readOnly ? t("roles.form.lacking") : undefined}
                                        className={clx(
                                          "inline-flex items-center gap-x-1.5 rounded-full border px-2 py-0.5",
                                          perms.has(key)
                                            ? "border-ui-border-interactive bg-ui-bg-highlight"
                                            : "border-ui-border-base"
                                        )}
                                      >
                                        <Checkbox
                                          id={id}
                                          checked={perms.has(key)}
                                          disabled={disabled(key)}
                                          onCheckedChange={() => toggle(area, key)}
                                        />
                                        <Label htmlFor={id} className="txt-compact-small">
                                          {extra.label}
                                        </Label>
                                      </span>
                                    );
                                  })}
                                </div>
                              </td>
                              <td className="px-4 py-2 text-center">
                                <Checkbox
                                  aria-label={`${area.label}: ${t("roles.form.full")}`}
                                  checked={fullOn}
                                  disabled={readOnly || allowedArea.length === 0}
                                  onCheckedChange={() =>
                                    setMany(allowedArea, !allowedArea.every((k) => perms.has(k)))
                                  }
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}

          {groups.length === 0 && (
            <Text size="small" className="py-6 text-center text-ui-fg-subtle">
              {t("roles.form.noMatch")}
            </Text>
          )}
          </>
          )}

          {unavailable.length > 0 && (
            <Text size="small" className="text-ui-fg-subtle">
              {t("roles.form.unavailableNote", {
                areas: unavailable.map((area) => area.label).join(", "),
              })}
            </Text>
          )}
        </div>
      </RouteFocusModal.Body>
      <RouteFocusModal.Footer>
        <div className="flex w-full items-center justify-between gap-x-4">
          <div className="flex flex-col">
            <Text size="small" className="text-ui-fg-subtle">
              {props.mode === "create"
                ? t("roles.form.footCreate")
                : props.role.member_count
                  ? t("roles.form.footEdit", { count: props.role.member_count })
                  : t("roles.form.footNoUsers")}
            </Text>
            {error && (
              <Text size="small" role="alert" className="text-ui-fg-error">
                {error}
              </Text>
            )}
          </div>
          <div className="flex items-center gap-x-2">
            <RouteFocusModal.Close asChild>
              <Button size="small" variant="secondary">
                {readOnly ? t("actions.close") : t("actions.cancel")}
              </Button>
            </RouteFocusModal.Close>
            {!readOnly && (
              <Button size="small" onClick={save} isLoading={create.isPending || update.isPending}>
                {props.mode === "create" ? t("roles.create") : t("actions.save")}
              </Button>
            )}
          </div>
        </div>
      </RouteFocusModal.Footer>
    </div>
  );
};
