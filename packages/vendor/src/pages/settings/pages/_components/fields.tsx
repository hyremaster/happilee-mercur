import { ArrowDownMini, ArrowUpMini, XMarkMini } from "@medusajs/icons";
import { Container, Heading, IconButton, Label, Select, Text, clx } from "@medusajs/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { MAX_LIMIT, MIN_LIMIT } from "./section-draft";

/** A titled card of the section editor. */
export const Card = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <Container className="divide-y p-0">
    <div className="px-4 py-3">
      <Heading level="h3">{title}</Heading>
      {hint && (
        <Text size="xsmall" className="text-ui-fg-subtle">
          {hint}
        </Text>
      )}
    </div>
    <div className="flex flex-col gap-4 px-4 py-4">{children}</div>
  </Container>
);

export type Choice<T extends string> = { value: T; label: string; hint?: string };

/** One of a few options, each a card with a line of help. */
export const ChoiceCards = <T extends string>({
  legend,
  value,
  options,
  onChange,
  testId,
}: {
  legend: string;
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
  testId: string;
}) => (
  <fieldset className="m-0 grid min-w-0 grid-cols-1 gap-2 border-0 p-0 sm:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]" data-testid={testId}>
    <legend className="sr-only">{legend}</legend>
    {options.map((o) => {
      const on = o.value === value;
      return (
        <button
          key={o.value}
          type="button"
          aria-pressed={on}
          onClick={() => onChange(o.value)}
          className={clx(
            "flex flex-col rounded-lg border px-3 py-2.5 text-left outline-none focus-visible:shadow-borders-focus",
            on ? "border-ui-border-interactive shadow-borders-interactive-with-active" : "border-ui-border-base hover:bg-ui-bg-base-hover"
          )}
          data-testid={`${testId}-${o.value}`}
        >
          <Text size="small" weight="plus">
            {o.label}
          </Text>
          {o.hint && (
            <Text size="xsmall" className="text-ui-fg-subtle">
              {o.hint}
            </Text>
          )}
        </button>
      );
    })}
  </fieldset>
);

/** "Show up to N", changed one at a time. */
export const CountStepper = ({ value, onChange, testId }: { value: number; onChange: (n: number) => void; testId: string }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1.5">
      <Text size="small" weight="plus">
        {t("storefrontPages.count.label")}
      </Text>
      <div className="border-ui-border-base inline-flex w-fit items-center overflow-hidden rounded-md border" data-testid={testId}>
        <button
          type="button"
          onClick={() => onChange(Math.max(MIN_LIMIT, value - 1))}
          disabled={value <= MIN_LIMIT}
          aria-label={t("storefrontPages.count.less")}
          className="bg-ui-bg-subtle hover:bg-ui-bg-subtle-hover h-8 w-8 outline-none focus-visible:shadow-borders-focus disabled:opacity-50"
        >
          −
        </button>
        <span className="txt-compact-small-plus min-w-[36px] text-center" aria-live="polite">
          {value}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(MAX_LIMIT, value + 1))}
          disabled={value >= MAX_LIMIT}
          aria-label={t("storefrontPages.count.more")}
          className="bg-ui-bg-subtle hover:bg-ui-bg-subtle-hover h-8 w-8 outline-none focus-visible:shadow-borders-focus disabled:opacity-50"
        >
          +
        </button>
      </div>
    </div>
  );
};

export type PickOption = { id: string; label: string };

/** An ordered list of picked items: reorder, remove, and add from the rest. */
export const PickedList = ({
  picked,
  options,
  onChange,
  addLabel,
  testId,
}: {
  picked: string[];
  options: PickOption[];
  onChange: (ids: string[]) => void;
  addLabel: string;
  testId: string;
}) => {
  const { t } = useTranslation();
  const labelOf = (id: string) => options.find((o) => o.id === id)?.label ?? id;
  const rest = options.filter((o) => !picked.includes(o.id));
  const move = (index: number, delta: -1 | 1) => {
    const next = [...picked];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      {picked.length > 0 && (
        <ol className="flex flex-col gap-1">
          {picked.map((id, index) => (
            <li key={id} className="border-ui-border-base flex items-center gap-1 rounded-md border py-1 pl-3 pr-1">
              <Text size="small" className="min-w-0 flex-1 truncate">
                {labelOf(id)}
              </Text>
              <IconButton size="small" variant="transparent" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t("storefrontPages.shelf.moveUp", { title: labelOf(id) })}>
                <ArrowUpMini />
              </IconButton>
              <IconButton
                size="small"
                variant="transparent"
                disabled={index === picked.length - 1}
                onClick={() => move(index, 1)}
                aria-label={t("storefrontPages.shelf.moveDown", { title: labelOf(id) })}
              >
                <ArrowDownMini />
              </IconButton>
              <IconButton size="small" variant="transparent" onClick={() => onChange(picked.filter((x) => x !== id))} aria-label={t("storefrontPages.shelf.remove", { title: labelOf(id) })}>
                <XMarkMini />
              </IconButton>
            </li>
          ))}
        </ol>
      )}
      {rest.length > 0 && (
        <div className="max-w-[320px]">
          <Select value="" onValueChange={(id) => id && onChange([...picked, id])}>
            <Select.Trigger aria-label={addLabel} data-testid={`${testId}-add`}>
              <Select.Value placeholder={addLabel} />
            </Select.Trigger>
            <Select.Content>
              {rest.map((o) => (
                <Select.Item key={o.id} value={o.id}>
                  {o.label}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
      )}
    </div>
  );
};

/** A labelled Select over a list of options. */
export const PickSelect = ({
  id,
  label,
  value,
  placeholder,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  options: PickOption[];
  onChange: (id: string) => void;
}) => (
  <div className="flex max-w-[360px] flex-col gap-1.5">
    <Label size="small" weight="plus" htmlFor={id}>
      {label}
    </Label>
    <Select value={value} onValueChange={onChange}>
      <Select.Trigger id={id} data-testid={id}>
        <Select.Value placeholder={placeholder} />
      </Select.Trigger>
      <Select.Content>
        {options.map((o) => (
          <Select.Item key={o.id} value={o.id}>
            {o.label}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  </div>
);
