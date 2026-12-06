'use client';

import { CalendarClock } from 'lucide-react';
import { useMemo } from 'react';
import { code } from '@/lib/strings';
import {
  EmptyState,
  ErrorNotice,
  NumberInput,
  Pane,
  Readout,
  Select,
  Spinner,
  TextInput,
  Toggle,
  ToolLayout,
  useFieldValues,
  useLiveResult,
} from '@/ui';
import { computeSchedule, scheduleReadout, withField } from './logic';
import { fields } from './options';
import { s } from './strings';

const COMMON = [
  { value: '', label: s.chooseCommon },
  { value: code`* * * * *`, label: s.everyMinute },
  { value: code`*/5 * * * *`, label: s.every5 },
  { value: code`*/15 * * * *`, label: s.every15 },
  { value: code`0 * * * *`, label: s.hourly },
  { value: code`0 0 * * *`, label: s.daily },
  { value: code`0 9 * * *`, label: s.daily9 },
  { value: code`30 9 * * 1-5`, label: s.weekdays },
  { value: code`0 8 * * 1`, label: s.weekly },
  { value: code`0 6 1 * *`, label: s.monthly },
  { value: code`0 18 L * *`, label: s.lastDay },
  { value: code`0 0 1 1,4,7,10 *`, label: s.quarterly },
  { value: code`0 0 1 1 *`, label: s.yearly },
];

const BUILDER = [
  { label: s.minute, allowed: s.allowedMinute },
  { label: s.hour, allowed: s.allowedHour },
  { label: s.dayOfMonth, allowed: s.allowedDayOfMonth },
  { label: s.month, allowed: s.allowedMonth },
  { label: s.dayOfWeek, allowed: s.allowedDayOfWeek },
];

function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export default function CronExpressionHelper() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const expression = values.expression;
  const parts = expression.trim().split(/\s+/).filter(Boolean);
  const editable = parts.length === 5 || parts.length === 6;
  const offset = parts.length === 6 ? 1 : 0;
  const shortcut = expression.trim().startsWith('@');

  const job = useMemo(
    () => ({ expression, zone: values.zone, count: values.count, use24: values.use24 }),
    [expression, values.zone, values.count, values.use24],
  );
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      if (current.expression.trim() === '') return null;
      const zone = current.zone === 'local' ? undefined : current.zone;
      const schedule = await computeSchedule(
        current.expression,
        { zone, count: current.count, use24: current.use24 },
        signal,
      );
      return scheduleReadout(schedule, zone ?? deviceZone(), zone, current);
    },
    200,
  );

  const empty = expression.trim() === '';
  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
      <Pane title={s.builder}>
        <div className="flex flex-col gap-4">
          <TextInput
            label={s.expression}
            value={expression}
            onChange={(next) => set('expression', next)}
            placeholder={s.expressionPlaceholder}
            hint={s.expressionHelp}
            maxLength={200}
            mono
          />
          <Select
            label={s.common}
            value=""
            options={COMMON}
            onChange={(next) => {
              if (next) set('expression', next);
            }}
          />
          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className="label-caps mb-1 text-ink-soft">{s.builder}</legend>
            <p className="text-xs text-ink-soft">{shortcut ? s.builderShortcut : s.builderHelp}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {BUILDER.map((entry, index) => (
                <TextInput
                  key={entry.label}
                  label={entry.label}
                  value={editable ? (parts[index + offset] ?? '') : ''}
                  placeholder="*"
                  onChange={(next) => set('expression', withField(expression, index, next))}
                  hint={entry.allowed}
                  disabled={shortcut}
                  mono
                />
              ))}
            </div>
            <p className="font-mono text-xs text-ink-soft">{s.syntaxHint}</p>
          </fieldset>
          <Select
            label={s.timeZone}
            value={values.zone}
            options={fields.zone.options}
            onChange={(next) => set('zone', next)}
          />
          <NumberInput
            label={s.count}
            value={values.count}
            min={fields.count.min}
            max={fields.count.max}
            step={1}
            onChange={(next) => set('count', next)}
          />
          <Toggle label={s.use24} checked={values.use24} onChange={(next) => set('use24', next)} />
        </div>
      </Pane>
      <Pane title={s.result}>
        {empty ? (
          <EmptyState icon={<CalendarClock aria-hidden="true" />} title={s.emptyTitle}>
            {s.emptyText}
          </EmptyState>
        ) : outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : outcome?.ok && outcome.value ? (
          <Readout data={outcome.value} />
        ) : pending ? (
          <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
            <Spinner />
            {s.working}
          </p>
        ) : null}
      </Pane>
    </ToolLayout>
  );
}
