import { Button, Container, Heading, Input, Label, Select, Switch, Text, toast } from "@medusajs/ui";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  useDeleteOverride,
  useSaveOverride,
  useSaveSlotTemplates,
  useUpdateBranch,
  type TemplateUpsert,
} from "../../_lib/branch-api";
import {
  DAY_KEYS,
  WEEKDAYS_MON_FIRST,
  buildSlotGrid,
  commonValue,
  formatClock,
  formatWindow,
  hoursByDay,
  minutesOf,
  toOpeningHours,
  uniformHours,
  varies,
  type Branch,
  type BranchSlots,
  type DayKey,
  type OpeningInterval,
  type SlotTemplate,
  type SlotWindow,
} from "../../_lib/branch-logic";
import { SaveBar } from "../../_components/save-bar";

type Draft = {
  windows: SlotWindow[];
  /** `${weekday}|${start}` → on */
  on: Record<string, boolean>;
  capacity: string;
  cutoff: string;
  hours: Array<{ day: DayKey; interval: OpeningInterval | null }>;
  perDay: boolean;
  fastOn: boolean;
  fastCap: string;
  prep: string;
};

const cellKey = (weekday: number, start: string) => `${weekday}|${start}`;
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const CUTOFFS = [0, 30, 60, 90, 120, 180, 240];

function toDraft(branch: Branch, slots: BranchSlots | undefined): Draft {
  const templates = slots?.templates ?? [];
  const grid = buildSlotGrid(templates);
  const on: Record<string, boolean> = {};
  for (const row of grid.rows) {
    for (const cell of row.cells) {
      if (cell.template) on[cellKey(row.weekday, cell.template.start_time)] = cell.template.is_active;
    }
  }
  const hours = slots?.opening_hours ?? branch.opening_hours ?? null;
  const fastCap = slots?.within12h_capacity ?? branch.within12h_capacity ?? null;
  return {
    windows: grid.windows,
    on,
    capacity: String(commonValue(templates, "capacity") ?? 25),
    cutoff: String(commonValue(templates, "cutoff_minutes") ?? 120),
    hours: hoursByDay(hours),
    perDay: !!hours && !uniformHours(hours),
    fastOn: (fastCap ?? 0) > 0,
    fastCap: String(fastCap && fastCap > 0 ? fastCap : 20),
    prep: String(slots?.prep_minutes ?? branch.prep_minutes ?? 45),
  };
}

const TimeSelect = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
  <Select size="small" value={value} onValueChange={onChange}>
    <Select.Trigger className="w-28" aria-label={label}>
      <Select.Value />
    </Select.Trigger>
    <Select.Content>
      {TIMES.map((tm) => (
        <Select.Item key={tm} value={tm}>
          {formatClock(tm)}
        </Select.Item>
      ))}
    </Select.Content>
  </Select>
);

/** Opening hours, the weekly delivery slot grid, express delivery and date exceptions. */
export const BranchSlotsTab = ({
  branch,
  slots,
  onDirtyChange,
}: {
  branch: Branch;
  slots: BranchSlots | undefined;
  onDirtyChange: (dirty: boolean) => void;
}) => {
  const { t } = useTranslation();
  const saveTemplates = useSaveSlotTemplates(branch.id);
  const updateBranch = useUpdateBranch();
  const saveOverride = useSaveOverride(branch.id);
  const deleteOverride = useDeleteOverride(branch.id);

  const initial = useMemo(() => toDraft(branch, slots), [branch, slots]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [baseline, setBaseline] = useState<Draft>(initial);
  const [newWindow, setNewWindow] = useState<SlotWindow>({ start_time: "18:00", end_time: "21:00" });
  const [exDate, setExDate] = useState("");
  const [exClosed, setExClosed] = useState(true);
  const [exCap, setExCap] = useState("");

  useEffect(() => {
    setDraft(initial);
    setBaseline(initial);
  }, [initial]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const templates = slots?.templates ?? [];
  const capVaries = varies(templates, "capacity") && draft.capacity === baseline.capacity;
  const cutoffVaries = varies(templates, "cutoff_minutes") && draft.cutoff === baseline.cutoff;
  const onCount = Object.values(draft.on).filter(Boolean).length;
  const uniform = draft.hours[0].interval ?? { open: "09:00", close: "21:00" };

  const toggle = (weekday: number, start: string) =>
    set({ on: { ...draft.on, [cellKey(weekday, start)]: !draft.on[cellKey(weekday, start)] } });

  const copyMonday = () => {
    const on = { ...draft.on };
    for (const w of draft.windows) {
      const monday = !!draft.on[cellKey(1, w.start_time)];
      for (const d of WEEKDAYS_MON_FIRST) on[cellKey(d, w.start_time)] = monday;
    }
    set({ on });
  };

  const addWindow = () => {
    const { start_time, end_time } = newWindow;
    if (minutesOf(end_time) <= minutesOf(start_time)) return toast.error(t("branches.slots.windowOrder"));
    if (draft.windows.some((w) => minutesOf(start_time) < minutesOf(w.end_time) && minutesOf(w.start_time) < minutesOf(end_time))) {
      return toast.error(t("branches.slots.windowOverlap"));
    }
    const on = { ...draft.on };
    for (const d of WEEKDAYS_MON_FIRST) on[cellKey(d, start_time)] = true;
    set({
      windows: [...draft.windows, newWindow].sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time)),
      on,
    });
  };

  const removeWindow = (w: SlotWindow) => {
    const on = { ...draft.on };
    for (const d of WEEKDAYS_MON_FIRST) delete on[cellKey(d, w.start_time)];
    set({ windows: draft.windows.filter((x) => x.start_time !== w.start_time), on });
  };

  const save = async () => {
    const capacity = Number(draft.capacity);
    const cutoff = Number(draft.cutoff);
    const standard = templates.filter((x) => x.type === "standard");
    const byKey = new Map(standard.map((x) => [cellKey(x.weekday, x.start_time), x]));
    const upsert: TemplateUpsert[] = [];
    const del: string[] = [];
    const applyCap = draft.capacity !== baseline.capacity;
    const applyCutoff = draft.cutoff !== baseline.cutoff;

    for (const w of draft.windows) {
      for (const weekday of WEEKDAYS_MON_FIRST) {
        const key = cellKey(weekday, w.start_time);
        const existing: SlotTemplate | undefined = byKey.get(key);
        if (draft.on[key]) {
          const next = {
            weekday,
            start_time: w.start_time,
            end_time: w.end_time,
            capacity: existing && !applyCap ? existing.capacity : capacity,
            cutoff_minutes: existing && !applyCutoff ? existing.cutoff_minutes : cutoff,
            type: "standard" as const,
            is_active: true,
          };
          if (
            !existing ||
            !existing.is_active ||
            existing.capacity !== next.capacity ||
            existing.cutoff_minutes !== next.cutoff_minutes ||
            existing.end_time !== next.end_time
          ) {
            upsert.push(next);
          }
        } else if (existing) {
          del.push(existing.id);
        }
      }
    }
    for (const x of standard) {
      if (!draft.windows.some((w) => w.start_time === x.start_time) && !del.includes(x.id)) del.push(x.id);
    }

    try {
      if (upsert.length || del.length) await saveTemplates.mutateAsync({ upsert, delete: del });
      await updateBranch.mutateAsync({
        id: branch.id,
        body: {
          opening_hours: toOpeningHours(
            draft.perDay ? draft.hours : draft.hours.map((h) => ({ day: h.day, interval: uniform }))
          ),
          prep_minutes: Number(draft.prep) || 0,
          within12h_capacity: draft.fastOn ? Number(draft.fastCap) || 0 : null,
        },
      });
      setBaseline(draft);
      toast.success(t("branches.slots.saved"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const valid =
    Number(draft.capacity) >= 0 &&
    draft.capacity.trim() !== "" &&
    Number(draft.prep) >= 0 &&
    (!draft.fastOn || Number(draft.fastCap) > 0);

  const addException = () =>
    saveOverride.mutate(
      { date: exDate, is_closed: exClosed, capacity_override: !exClosed && exCap.trim() ? Number(exCap) : null },
      {
        onSuccess: () => {
          setExDate("");
          setExCap("");
          toast.success(t("branches.slots.exceptionSaved"));
        },
        onError: (e: Error) => toast.error(e.message),
      }
    );

  const overrides = [...(slots?.overrides ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const dayLabel = (d: DayKey) => t(`branches.days.${d}`);

  return (
    <div className="flex flex-col gap-3">
      <Container className="flex flex-col gap-3 px-6 py-4" data-testid="branch-slot-rules">
        <Heading level="h2">{t("branches.slots.rulesTitle")}</Heading>
        <div className="txt-small flex flex-wrap items-center gap-2">
          {t("branches.slots.capacity1")}
          <Input
            size="small"
            inputMode="numeric"
            className="w-16"
            aria-label={t("branches.slots.capacityLabel")}
            value={draft.capacity}
            onChange={(e) => set({ capacity: e.target.value.replace(/\D/g, "") })}
          />
          {t("branches.slots.capacity2")}
          {capVaries && <Text size="xsmall" className="text-ui-fg-subtle">({t("branches.slots.varies")})</Text>}
        </div>
        <div className="txt-small flex flex-wrap items-center gap-2">
          {t("branches.slots.cutoff1")}
          <Select size="small" value={draft.cutoff} onValueChange={(v) => set({ cutoff: v })}>
            <Select.Trigger className="w-36" aria-label={t("branches.slots.cutoffLabel")}>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {[...new Set([...CUTOFFS, Number(draft.cutoff)])].sort((a, b) => a - b).map((m) => (
                <Select.Item key={m} value={String(m)}>
                  {m === 0 ? t("branches.slots.cutoffNone") : m % 60 === 0 ? t("branches.slots.hours", { count: m / 60 }) : t("branches.slots.minutes", { count: m })}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
          {t("branches.slots.cutoff2")}
          {cutoffVaries && <Text size="xsmall" className="text-ui-fg-subtle">({t("branches.slots.varies")})</Text>}
        </div>
        <div className="flex flex-col gap-2">
          {!draft.perDay ? (
            <div className="txt-small flex flex-wrap items-center gap-2">
              {t("branches.slots.open1")}
              <TimeSelect
                label={t("branches.slots.opens")}
                value={uniform.open}
                onChange={(v) => set({ hours: draft.hours.map((h) => ({ ...h, interval: { open: v, close: uniform.close } })) })}
              />
              {t("branches.slots.open2")}
              <TimeSelect
                label={t("branches.slots.closes")}
                value={uniform.close}
                onChange={(v) => set({ hours: draft.hours.map((h) => ({ ...h, interval: { open: uniform.open, close: v } })) })}
              />
              {t("branches.slots.open3")}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {draft.hours.map((h, i) => (
                <div key={h.day} className="txt-small flex flex-wrap items-center gap-2">
                  <span className="w-12">{dayLabel(h.day)}</span>
                  <Switch
                    aria-label={t("branches.slots.openOn", { day: dayLabel(h.day) })}
                    checked={!!h.interval}
                    onCheckedChange={(v) =>
                      set({ hours: draft.hours.map((x, j) => (j === i ? { ...x, interval: v ? uniform : null } : x)) })
                    }
                  />
                  {h.interval ? (
                    <>
                      <TimeSelect
                        label={t("branches.slots.opens")}
                        value={h.interval.open}
                        onChange={(v) =>
                          set({ hours: draft.hours.map((x, j) => (j === i && x.interval ? { ...x, interval: { ...x.interval, open: v } } : x)) })
                        }
                      />
                      –
                      <TimeSelect
                        label={t("branches.slots.closes")}
                        value={h.interval.close}
                        onChange={(v) =>
                          set({ hours: draft.hours.map((x, j) => (j === i && x.interval ? { ...x, interval: { ...x.interval, close: v } } : x)) })
                        }
                      />
                    </>
                  ) : (
                    <Text size="small" className="text-ui-fg-subtle">
                      {t("branches.slots.closed")}
                    </Text>
                  )}
                </div>
              ))}
            </div>
          )}
          <Button size="small" variant="transparent" className="w-fit" onClick={() => set({ perDay: !draft.perDay })}>
            {draft.perDay ? t("branches.slots.sameEveryDay") : t("branches.slots.perDay")}
          </Button>
        </div>
      </Container>

      <Container className="flex flex-col gap-3 px-6 py-4" data-testid="branch-slot-grid">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <Heading level="h2">{t("branches.slots.gridTitle")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("branches.slots.gridHint", { count: onCount, orders: onCount * (Number(draft.capacity) || 0) })}
            </Text>
          </div>
          {draft.windows.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button size="small" variant="secondary" onClick={copyMonday}>
                {t("branches.slots.copyMonday")}
              </Button>
              <Button
                size="small"
                variant="secondary"
                onClick={() => {
                  const on: Record<string, boolean> = {};
                  for (const w of draft.windows) for (const d of WEEKDAYS_MON_FIRST) on[cellKey(d, w.start_time)] = true;
                  set({ on });
                }}
              >
                {t("branches.slots.allOn")}
              </Button>
            </div>
          )}
        </div>

        {draft.windows.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">
            {t("branches.slots.noWindows")}
          </Text>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-separate border-spacing-1.5">
              <thead>
                <tr>
                  <th scope="col" className="w-14" />
                  {draft.windows.map((w) => (
                    <th key={w.start_time} scope="col" className="txt-compact-xsmall-plus text-ui-fg-subtle text-left font-normal">
                      <span className="flex items-center gap-1">
                        {formatWindow(w.start_time, w.end_time)}
                        <button
                          type="button"
                          className="text-ui-fg-muted hover:text-ui-fg-base px-1"
                          aria-label={t("branches.slots.removeWindow", { window: formatWindow(w.start_time, w.end_time) })}
                          onClick={() => removeWindow(w)}
                        >
                          ×
                        </button>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {WEEKDAYS_MON_FIRST.map((weekday) => (
                  <tr key={weekday}>
                    <th scope="row" className="txt-compact-small-plus text-left">
                      {dayLabel(DAY_KEYS[weekday])}
                    </th>
                    {draft.windows.map((w) => {
                      const on = !!draft.on[cellKey(weekday, w.start_time)];
                      return (
                        <td key={w.start_time}>
                          <button
                            type="button"
                            aria-pressed={on}
                            aria-label={`${dayLabel(DAY_KEYS[weekday])} ${formatWindow(w.start_time, w.end_time)}`}
                            onClick={() => toggle(weekday, w.start_time)}
                            className={`txt-compact-small-plus h-9 w-full rounded-md border transition-colors ${
                              on
                                ? "border-ui-tag-blue-border bg-ui-tag-blue-bg text-ui-tag-blue-text"
                                : "border-ui-border-base bg-ui-bg-subtle text-ui-fg-muted"
                            }`}
                          >
                            {on ? t("branches.slots.on") : t("branches.slots.off")}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="txt-small flex flex-wrap items-center gap-2">
          {t("branches.slots.addWindow1")}
          <TimeSelect label={t("branches.slots.opens")} value={newWindow.start_time} onChange={(v) => setNewWindow((w) => ({ ...w, start_time: v }))} />
          –
          <TimeSelect label={t("branches.slots.closes")} value={newWindow.end_time} onChange={(v) => setNewWindow((w) => ({ ...w, end_time: v }))} />
          <Button size="small" variant="secondary" onClick={addWindow}>
            {t("branches.slots.addWindow")}
          </Button>
        </div>
        {templates.some((x) => x.type === "express") && (
          <Text size="xsmall" className="text-ui-fg-subtle">
            {t("branches.slots.expressKept", { count: templates.filter((x) => x.type === "express").length })}
          </Text>
        )}
      </Container>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <Container className="flex flex-1 flex-col gap-3 px-6 py-4" data-testid="branch-fast-delivery">
          <div className="flex items-start gap-3">
            <Switch id="branch-fast" checked={draft.fastOn} onCheckedChange={(v) => set({ fastOn: v })} className="mt-0.5" />
            <div>
              <Label htmlFor="branch-fast" size="small" weight="plus">
                {t("branches.slots.fastTitle")}
              </Label>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {t("branches.slots.fastHint")}
              </Text>
            </div>
          </div>
          {draft.fastOn && (
            <div className="txt-small flex flex-wrap items-center gap-2">
              {t("branches.slots.fast1")}
              <Input
                size="small"
                inputMode="numeric"
                className="w-16"
                aria-label={t("branches.slots.fastCapLabel")}
                value={draft.fastCap}
                onChange={(e) => set({ fastCap: e.target.value.replace(/\D/g, "") })}
              />
              {t("branches.slots.fast2")}
            </div>
          )}
          <div className="txt-small flex flex-wrap items-center gap-2">
            {t("branches.slots.prep1")}
            <Input
              size="small"
              inputMode="numeric"
              className="w-16"
              aria-label={t("branches.slots.prepLabel")}
              value={draft.prep}
              onChange={(e) => set({ prep: e.target.value.replace(/\D/g, "") })}
            />
            {t("branches.slots.prep2")}
          </div>
        </Container>

        <Container className="flex flex-1 flex-col gap-3 px-6 py-4" data-testid="branch-exceptions">
          <Heading level="h2">{t("branches.slots.exceptionsTitle")}</Heading>
          {overrides.length === 0 && (
            <Text size="small" className="text-ui-fg-subtle">
              {t("branches.slots.noExceptions")}
            </Text>
          )}
          {overrides.map((o) => (
            <div key={o.id} className="border-ui-border-base flex items-center justify-between gap-2 border-t pt-2">
              <Text size="small">
                <span className="font-medium">{new Date(`${o.date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", weekday: "short" })}</span>
                {" · "}
                {o.is_closed
                  ? t("branches.slots.exClosed")
                  : t("branches.slots.exCapacity", { count: o.capacity_override ?? 0 })}
              </Text>
              <Button size="small" variant="transparent" onClick={() => deleteOverride.mutate(o.id)}>
                {t("actions.remove")}
              </Button>
            </div>
          ))}
          <div className="border-ui-border-base flex flex-wrap items-center gap-2 border-t pt-3">
            <Input
              size="small"
              type="date"
              className="w-40"
              aria-label={t("branches.slots.exDate")}
              value={exDate}
              onChange={(e) => setExDate(e.target.value)}
            />
            <Select size="small" value={exClosed ? "closed" : "capacity"} onValueChange={(v) => setExClosed(v === "closed")}>
              <Select.Trigger className="w-40" aria-label={t("branches.slots.exKind")}>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="closed">{t("branches.slots.exClosed")}</Select.Item>
                <Select.Item value="capacity">{t("branches.slots.exFewer")}</Select.Item>
              </Select.Content>
            </Select>
            {!exClosed && (
              <Input
                size="small"
                inputMode="numeric"
                className="w-20"
                aria-label={t("branches.slots.capacityLabel")}
                value={exCap}
                onChange={(e) => setExCap(e.target.value.replace(/\D/g, ""))}
              />
            )}
            <Button
              size="small"
              variant="secondary"
              disabled={!exDate || (!exClosed && !exCap)}
              isLoading={saveOverride.isPending}
              onClick={addException}
            >
              {t("branches.slots.addException")}
            </Button>
          </div>
        </Container>
      </div>

      <SaveBar
        dirty={dirty}
        saving={saveTemplates.isPending || updateBranch.isPending}
        canSave={valid}
        what={t("branches.slots.what")}
        onSave={() => void save()}
        onDiscard={() => setDraft(baseline)}
      />
    </div>
  );
};
