import { StorefrontSectionType } from "@mercurjs/types";
import { ExclamationCircle } from "@medusajs/icons";
import { Button, Checkbox, Container, DatePicker, Heading, Input, Label, Text, clx } from "@medusajs/ui";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Card, ChoiceCards } from "./fields";
import {
  autoSeeAllUrl,
  isBanner,
  type PickerRefs,
  type SectionDraft,
  type SectionProblem,
} from "./section-draft";
import { StatusBadge, type RowStatus } from "./section-list";
import { TYPE_FIELDS } from "./type-fields";

type SectionEditorProps = {
  draft: SectionDraft;
  onChange: (next: SectionDraft) => void;
  title: string;
  status: RowStatus;
  problem: SectionProblem | null;
  refs: PickerRefs;
  onDuplicate: () => void;
  onDelete: () => void;
  busy: boolean;
};

/** Everything about one section, grouped as shoppers meet it: heading, content, then when it shows. */
export const SectionEditor = ({ draft, onChange, title, status, problem, refs, onDuplicate, onDelete, busy }: SectionEditorProps) => {
  const { t } = useTranslation();
  const uid = useId();
  const set = (patch: Partial<SectionDraft>) => onChange({ ...draft, ...patch });
  const Fields = TYPE_FIELDS[draft.type];

  return (
    <div className="flex flex-col gap-3" data-testid="page-section-editor">
      <Container className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t(`storefrontPages.types.${draft.type}`)}
            </Text>
            <StatusBadge status={status} />
          </div>
          <Heading level="h2" className="truncate">
            {title}
          </Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t(`storefrontPages.typeHelp.${draft.type}`)}
          </Text>
        </div>
        <div className="flex gap-2">
          <Button size="small" variant="secondary" onClick={onDuplicate} disabled={busy || !draft.id} data-testid="page-section-duplicate">
            {t("storefrontPages.editor.duplicate")}
          </Button>
          <Button size="small" variant="secondary" onClick={onDelete} disabled={busy} className="text-ui-fg-error" data-testid="page-section-delete">
            {t("storefrontPages.editor.delete")}
          </Button>
        </div>
      </Container>

      {problem && (
        <div
          className="bg-ui-tag-orange-bg border-ui-tag-orange-border text-ui-tag-orange-text flex items-start gap-2 rounded-lg border px-3 py-2"
          data-testid="page-section-problem"
        >
          <ExclamationCircle className="mt-0.5 shrink-0" />
          <Text size="small">{t(`storefrontPages.problems.${problem}`)}</Text>
        </div>
      )}

      <Card title={t("storefrontPages.heading.title")} hint={t("storefrontPages.heading.hint")}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label size="small" weight="plus" htmlFor={`${uid}-title`}>
              {t("storefrontPages.heading.titleLabel")}
            </Label>
            <Input
              id={`${uid}-title`}
              value={draft.title}
              maxLength={160}
              placeholder={t("storefrontPages.heading.titlePlaceholder")}
              onChange={(e) => set({ title: e.target.value })}
              data-testid="page-section-title"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label size="small" weight="plus" htmlFor={`${uid}-subtitle`}>
              {t("storefrontPages.heading.subtitle")} <span className="text-ui-fg-muted font-normal">{t("storefrontNav.optional")}</span>
            </Label>
            <Input id={`${uid}-subtitle`} value={draft.subtitle} maxLength={400} onChange={(e) => set({ subtitle: e.target.value })} />
          </div>
        </div>
        {!isBanner(draft.type) && <SeeAll draft={draft} set={set} refs={refs} />}
      </Card>

      <Fields draft={draft} set={set} refs={refs} />

      <Schedule draft={draft} set={set} />
    </div>
  );
};

const SeeAll = ({ draft, set, refs }: { draft: SectionDraft; set: (patch: Partial<SectionDraft>) => void; refs: PickerRefs }) => {
  const { t } = useTranslation();
  const uid = useId();
  const auto = autoSeeAllUrl(draft, refs);
  const [typing, setTyping] = useState(Boolean(draft.see_all_custom));
  const custom = typing || !auto;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Checkbox id={`${uid}-see-all`} checked={draft.see_all} onCheckedChange={(v) => set({ see_all: v === true })} data-testid="page-see-all" />
        <Label size="small" htmlFor={`${uid}-see-all`}>
          {t("storefrontPages.seeAll.label")}
        </Label>
      </div>
      {draft.see_all && !custom && (
        <div className="flex flex-wrap items-center gap-2 pl-6">
          <Text size="small" className="text-ui-fg-subtle">
            {t("storefrontPages.seeAll.opens", { url: auto })}
          </Text>
          <Button size="small" variant="transparent" onClick={() => setTyping(true)}>
            {t("storefrontPages.seeAll.change")}
          </Button>
        </div>
      )}
      {draft.see_all && custom && (
        <div className="flex max-w-[420px] flex-col gap-1.5 pl-6">
          <Label size="small" weight="plus" htmlFor={`${uid}-see-all-url`}>
            {t("storefrontPages.seeAll.url")}
          </Label>
          <Input
            id={`${uid}-see-all-url`}
            value={draft.see_all_custom}
            maxLength={500}
            placeholder={auto || t("storefrontPages.seeAll.placeholder")}
            onChange={(e) => set({ see_all_custom: e.target.value })}
          />
          {auto && (
            <Button
              size="small"
              variant="transparent"
              className="w-fit"
              onClick={() => {
                setTyping(false);
                set({ see_all_custom: "" });
              }}
            >
              {t("storefrontPages.seeAll.auto")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

const Schedule = ({ draft, set }: { draft: SectionDraft; set: (patch: Partial<SectionDraft>) => void }) => {
  const { t } = useTranslation();
  const uid = useId();
  const toDate = (iso: string | null) => (iso ? new Date(iso) : null);
  const canCountdown = draft.type === StorefrontSectionType.PRODUCT_RAIL && Boolean(draft.ends_at);

  return (
    <Card title={t("storefrontPages.schedule.title")} hint={t("storefrontPages.schedule.hint")}>
      <ChoiceCards
        legend={t("storefrontPages.schedule.title")}
        value={draft.schedule}
        onChange={(schedule) => set({ schedule })}
        testId="page-schedule"
        options={[
          { value: "always", label: t("storefrontPages.schedule.always"), hint: t("storefrontPages.schedule.alwaysHint") },
          { value: "between", label: t("storefrontPages.schedule.between"), hint: t("storefrontPages.schedule.betweenHint") },
        ]}
      />
      {draft.schedule === "between" && (
        <div className="flex flex-wrap gap-4">
          <div className={clx("flex w-[260px] flex-col gap-1.5")}>
            <Text size="small" weight="plus" id={`${uid}-from`}>
              {t("storefrontPages.schedule.from")}
            </Text>
            <DatePicker
              aria-labelledby={`${uid}-from`}
              granularity="minute"
              value={toDate(draft.starts_at)}
              onChange={(d) => set({ starts_at: d ? d.toISOString() : null })}
            />
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("storefrontPages.schedule.noStart")}
            </Text>
          </div>
          <div className="flex w-[260px] flex-col gap-1.5">
            <Text size="small" weight="plus" id={`${uid}-until`}>
              {t("storefrontPages.schedule.until")}
            </Text>
            <DatePicker
              aria-labelledby={`${uid}-until`}
              granularity="minute"
              value={toDate(draft.ends_at)}
              onChange={(d) => set({ ends_at: d ? d.toISOString() : null })}
            />
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("storefrontPages.schedule.noEnd")}
            </Text>
          </div>
        </div>
      )}
      {draft.schedule === "between" && canCountdown && (
        <div className="flex items-center gap-2">
          <Checkbox id={`${uid}-countdown`} checked={draft.show_countdown} onCheckedChange={(v) => set({ show_countdown: v === true })} />
          <Label size="small" htmlFor={`${uid}-countdown`}>
            {t("storefrontPages.schedule.countdown")}
          </Label>
        </div>
      )}
    </Card>
  );
};
