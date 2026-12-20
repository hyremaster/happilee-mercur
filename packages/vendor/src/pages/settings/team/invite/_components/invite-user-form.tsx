import { useState } from "react";

import { Alert, Button, Heading, Input, Label, Text, Textarea, toast } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { RouteFocusModal } from "@components/modals";
import { KeyboundForm } from "@components/utilities/keybound-form/keybound-form";
import { buildInviteUrl, TeamInvite, useInviteMembers, useMe, useVendorRoles } from "@hooks/api";

import { AccessSummary } from "../../_components/access-summary";
import { BranchAccessField, BranchAccessValue } from "../../_components/branch-access-field";
import { RoleSelect } from "../../_components/role-select";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PEOPLE = 25;

/** Splits pasted text into addresses: commas, semicolons, spaces or new lines. */
const parseEmails = (text: string) =>
  text
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);

const copyLink = async (url: string, done: string) => {
  try {
    await navigator.clipboard.writeText(url);
    toast.success(done);
  } catch {
    toast.error(url);
  }
};

/** Invite one or more people with one role and the same branches. */
export const InviteUserForm = () => {
  const { t } = useTranslation();
  const { seller_member } = useMe();
  const sellerId = seller_member?.seller?.id;
  const { roles = [] } = useVendorRoles();
  const invite = useInviteMembers(sellerId);

  const [text, setText] = useState("");
  const [roleId, setRoleId] = useState("");
  const [branches, setBranches] = useState<BranchAccessValue>({ location_access: "all", location_ids: [] });
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<TeamInvite[]>([]);

  const emails = parseEmails(text);
  const invalid = emails.filter((email) => !EMAIL.test(email));
  const role = roles.find((r) => r.id === roleId);

  const submit = async () => {
    setError(null);
    if (!emails.length) return setError(t("team.inviteForm.needEmail"));
    if (invalid.length) return setError(t("team.inviteForm.invalid", { emails: invalid.join(", ") }));
    if (emails.length > MAX_PEOPLE) return setError(t("team.inviteForm.tooMany", { count: MAX_PEOPLE }));
    if (!roleId) return setError(t("users.inviteForm.validation.roleRequired"));
    if (branches.location_access === "selected" && !branches.location_ids.length) {
      return setError(t("users.branchAccess.required"));
    }
    try {
      const result = await invite.mutateAsync({
        emails,
        role_id: roleId,
        location_access: branches.location_access,
        location_ids: branches.location_access === "selected" ? branches.location_ids : null,
      });
      setSent(result.member_invites ?? []);
      setText("");
      toast.success(t("team.inviteForm.sent", { count: result.member_invites?.length ?? emails.length }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <KeyboundForm
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex h-full flex-col overflow-hidden"
    >
      <RouteFocusModal.Header />
      <RouteFocusModal.Body className="flex flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-y-6 px-2 py-12">
          <div>
            <Heading>{t("team.invitePeople")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("team.inviteForm.hint")}
            </Text>
          </div>

          {sent.length > 0 && (
            <div className="flex flex-col gap-y-2 rounded-lg border border-ui-border-base bg-ui-bg-subtle p-4">
              <Text size="small" weight="plus">
                {t("team.inviteForm.links", { count: sent.length })}
              </Text>
              {sent.map((item) =>
                item.token ? (
                  <div key={item.id} className="flex items-center gap-x-2">
                    <Text size="small" className="w-56 shrink-0 truncate">
                      {item.email}
                    </Text>
                    <div className="min-w-0 flex-1">
                      <Input readOnly size="small" value={buildInviteUrl(item.token)} aria-label={t("users.copyInviteLink")} />
                    </div>
                    <Button
                      type="button"
                      size="small"
                      variant="secondary"
                      onClick={() => copyLink(buildInviteUrl(item.token!), t("users.inviteLink.copied"))}
                    >
                      {t("users.inviteLink.copy")}
                    </Button>
                  </div>
                ) : null
              )}
              <Text size="xsmall" className="text-ui-fg-subtle">
                {t("users.inviteLink.hint")}
              </Text>
            </div>
          )}

          {error && (
            <Alert variant="error" dismissible={false}>
              {error}
            </Alert>
          )}

          <div className="flex flex-col gap-y-2">
            <Label htmlFor="invite-emails" weight="plus">
              {t("team.inviteForm.emails")}
            </Label>
            <Textarea
              id="invite-emails"
              rows={3}
              value={text}
              placeholder={t("team.inviteForm.emailsPlaceholder")}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
            />
            <Text size="xsmall" className={invalid.length ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
              {invalid.length
                ? t("team.inviteForm.invalid", { emails: invalid.join(", ") })
                : emails.length
                  ? t("team.inviteForm.count", { count: emails.length })
                  : t("team.inviteForm.emailsHint")}
            </Text>
          </div>

          <div className="flex flex-col gap-y-2">
            <Label weight="plus">{t("fields.role")}</Label>
            <RoleSelect value={roleId} onChange={setRoleId} />
            {role?.description && (
              <Text size="xsmall" className="text-ui-fg-subtle">
                {role.description}
              </Text>
            )}
          </div>

          {role && <AccessSummary permissions={role.permissions} title={t("team.theyCan")} />}

          <BranchAccessField value={branches} onChange={setBranches} />

          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("team.inviteForm.expiry")}{" "}
            <Link to="/settings/users/invites" className="text-ui-fg-interactive">
              {t("team.inviteForm.seePending")}
            </Link>
          </Text>
        </div>
      </RouteFocusModal.Body>
      <RouteFocusModal.Footer>
        <div className="flex items-center justify-end gap-x-2">
          <RouteFocusModal.Close asChild>
            <Button size="small" variant="secondary">
              {t("actions.close")}
            </Button>
          </RouteFocusModal.Close>
          <Button size="small" type="submit" isLoading={invite.isPending} disabled={!emails.length}>
            {emails.length > 1
              ? t("team.inviteForm.sendMany", { count: emails.length })
              : t("users.sendInvite")}
          </Button>
        </div>
      </RouteFocusModal.Footer>
    </KeyboundForm>
  );
};
