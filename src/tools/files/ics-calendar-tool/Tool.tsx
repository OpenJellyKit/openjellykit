'use client';

import {
  Bell,
  Calendar,
  Clock,
  Eye,
  FileUp,
  Link2,
  MapPin,
  Repeat,
  Sparkles,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { readText } from '@/lib/files';
import {
  Badge,
  Button,
  CopyButton,
  DownloadButton,
  EmptyState,
  Notice,
  NumberInput,
  Pane,
  Segmented,
  Select,
  TextArea,
  TextInput,
  Toggle,
  ToolLayout,
  useFieldValues,
  useToolFileTarget,
} from '@/ui';
import {
  buildIcsFromDraft,
  exportCalendar,
  exportEventsToIcs,
  formatEventTimeRange,
  MAX_FILE_BYTES,
  parseIcs,
  slugifyFilename,
  type BuilderDraft,
  type IcsEvent,
} from './logic';
import {
  EXPORT_LABELS,
  fields,
  MODE_LABELS,
  REMINDER_LABELS,
  REPEAT_LABELS,
  TIMEZONE_LABELS,
  type ExportFormat,
  type ReminderChoice,
  type RepeatChoice,
  type TimezoneChoice,
  type ToolMode,
} from './options';
import { s } from './strings';

const MODE_OPTIONS = (Object.keys(MODE_LABELS) as ToolMode[]).map((value) => ({
  value,
  label: MODE_LABELS[value],
}));

const EXPORT_OPTIONS = (Object.keys(EXPORT_LABELS) as ExportFormat[]).map((value) => ({
  value,
  label: EXPORT_LABELS[value],
}));

const TIMEZONE_OPTIONS = (Object.keys(TIMEZONE_LABELS) as TimezoneChoice[]).map((value) => ({
  value,
  label: TIMEZONE_LABELS[value],
}));

const REPEAT_OPTIONS = (Object.keys(REPEAT_LABELS) as RepeatChoice[]).map((value) => ({
  value,
  label: REPEAT_LABELS[value],
}));

const REMINDER_OPTIONS = (Object.keys(REMINDER_LABELS) as ReminderChoice[]).map((value) => ({
  value,
  label: REMINDER_LABELS[value],
}));

const INITIAL_DRAFT: BuilderDraft = {
  summary: s.defaultDraftSummary,
  allDay: false,
  startDate: '2026-07-15',
  startTime: '10:00',
  endDate: '2026-07-15',
  endTime: '11:00',
  timezone: 'UTC',
  location: s.defaultDraftLocation,
  organizer: 'host@example.com',
  attendees: 'alex@example.com, sam@example.com',
  repeat: 'NONE',
  repeatCount: 4,
  reminder: '-PT15M',
  url: '',
  description: s.defaultDraftDescription,
};

function statusBadge(status?: string): {
  label: string;
  tone: 'neutral' | 'ok' | 'warn' | 'danger';
} | null {
  if (!status) return null;
  if (status === 'CONFIRMED') return { label: s.statusConfirmed, tone: 'ok' };
  if (status === 'TENTATIVE') return { label: s.statusTentative, tone: 'warn' };
  if (status === 'CANCELLED') return { label: s.statusCancelled, tone: 'danger' };
  return { label: status, tone: 'neutral' };
}

function partstatInfo(partstat?: string): {
  label: string;
  tone: 'neutral' | 'ok' | 'warn' | 'danger';
} | null {
  if (!partstat) return null;
  if (partstat === 'ACCEPTED') return { label: s.partstatAccepted, tone: 'ok' };
  if (partstat === 'TENTATIVE') return { label: s.partstatTentative, tone: 'warn' };
  if (partstat === 'DECLINED') return { label: s.partstatDeclined, tone: 'danger' };
  if (partstat === 'NEEDS-ACTION') return { label: s.partstatNeedsAction, tone: 'neutral' };
  if (partstat === 'DELEGATED') return { label: s.partstatDelegated, tone: 'neutral' };
  return null;
}

function EventCard({
  event,
  calName,
  method,
}: {
  event: IcsEvent;
  calName?: string;
  method?: string;
}) {
  const status = statusBadge(event.status);
  const singleIcs = useMemo(
    () => exportEventsToIcs([event], calName, method),
    [event, calName, method],
  );
  const singleFilename = `${slugifyFilename(event.summary, 'event')}.ics`;

  return (
    <article
      data-testid="ics-event-card"
      className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-line bg-sunken/40 p-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="text-sm leading-snug font-semibold text-ink">{event.summary}</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {event.start?.allDay ? <Badge tone="info">{s.allDayBadge}</Badge> : null}
            {event.rrule ? <Badge tone="info">{s.recurringBadge}</Badge> : null}
            {status ? <Badge tone={status.tone}>{status.label}</Badge> : null}
          </div>
        </div>
        <DownloadButton
          filename={singleFilename}
          content={singleIcs}
          type="text/calendar;charset=utf-8"
          label={s.saveSingleEvent}
          what={s.saveSingleEventWhat(event.summary)}
          variant="ghost"
        />
      </div>

      <dl className="flex flex-col gap-1.5 text-xs text-ink-soft">
        <div>
          <dt className="sr-only">{s.labelWhen}</dt>
          <dd className="flex items-start gap-2">
            <Clock className="mt-0.5 size-3.5 shrink-0 text-accent-text" aria-hidden="true" />
            <span className="min-w-0 font-mono text-ink tabular">
              {formatEventTimeRange(event)}
              {event.durationLabel ? (
                <span className="ml-2 text-ink-faint">({event.durationLabel})</span>
              ) : null}
            </span>
          </dd>
        </div>

        {event.rruleSummary ? (
          <div>
            <dt className="sr-only">{s.labelRecurrence}</dt>
            <dd className="flex items-start gap-2">
              <Repeat className="mt-0.5 size-3.5 shrink-0 text-accent-text" aria-hidden="true" />
              <span className="min-w-0 text-ink-soft">{event.rruleSummary}</span>
            </dd>
          </div>
        ) : null}

        {event.location ? (
          <div>
            <dt className="sr-only">{s.labelLocation}</dt>
            <dd className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
              <span className="min-w-0 break-words">{event.location}</span>
            </dd>
          </div>
        ) : null}

        {event.organizer ? (
          <div>
            <dt className="sr-only">{s.labelOrganizer}</dt>
            <dd className="flex items-start gap-2">
              <User className="mt-0.5 size-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
              <span className="min-w-0 break-words">
                <span className="text-ink-faint">{s.labelOrganizer}: </span>
                {event.organizer.name
                  ? `${event.organizer.name} (${event.organizer.email})`
                  : event.organizer.email}
              </span>
            </dd>
          </div>
        ) : null}

        {event.attendees.length > 0 ? (
          <div>
            <dt className="sr-only">{s.labelAttendees}</dt>
            <dd className="flex items-start gap-2">
              <Users className="mt-0.5 size-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {event.attendees.map((att, idx) => {
                  const ps = partstatInfo(att.partstat);
                  return (
                    <span
                      key={`${att.email}-${idx}`}
                      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded border border-line bg-surface px-1.5 py-0.5 text-2xs text-ink"
                    >
                      <span className="break-all">{att.name ?? att.email}</span>
                      {ps ? <Badge tone={ps.tone}>{ps.label}</Badge> : null}
                    </span>
                  );
                })}
              </div>
            </dd>
          </div>
        ) : null}

        {event.alarms.length > 0 ? (
          <div>
            <dt className="sr-only">{s.labelAlarms}</dt>
            <dd className="flex items-start gap-2">
              <Bell className="mt-0.5 size-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
              <div className="flex min-w-0 flex-wrap gap-1.5">
                {event.alarms.map((alarm, idx) => (
                  <span
                    key={`${alarm.trigger}-${idx}`}
                    className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-2xs text-ink-soft"
                  >
                    {alarm.triggerLabel}
                  </span>
                ))}
              </div>
            </dd>
          </div>
        ) : null}

        {event.url ? (
          <div>
            <dt className="sr-only">{s.labelLink}</dt>
            <dd className="flex items-start gap-2">
              <Link2 className="mt-0.5 size-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
              <span className="min-w-0 font-mono text-2xs break-all text-accent-text">
                {event.url}
              </span>
            </dd>
          </div>
        ) : null}
      </dl>

      {event.description ? (
        <p className="rounded border border-line/70 bg-surface px-2.5 py-2 text-xs leading-relaxed break-words whitespace-pre-wrap text-ink-soft">
          {event.description}
        </p>
      ) : null}
    </article>
  );
}

export default function IcsCalendarTool() {
  const { values, set } = useFieldValues(fields, { persist: 'none' });
  const [icsText, setIcsText] = useState<string>(s.sampleSprintText);
  const [sourceStem, setSourceStem] = useState<string>('product-sprint-14');
  const [fileError, setFileError] = useState<string | null>(null);
  const [query, setQuery] = useState<string>('');
  const [draft, setDraft] = useState<BuilderDraft>(INITIAL_DRAFT);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadFile(file: File) {
    setFileError(null);
    if (file.size > MAX_FILE_BYTES) {
      setFileError(s.errorFileTooLarge(Math.round(MAX_FILE_BYTES / (1024 * 1024))));
      return;
    }
    try {
      const contents = await readText(file);
      setIcsText(contents);
      const stem = file.name.replace(/\.[^.]+$/, '').trim() || 'calendar';
      setSourceStem(stem);
      set('mode', 'inspect');
    } catch {
      setFileError(s.errorFileRead);
    }
  }

  useToolFileTarget({
    accept: ['.ics', '.ical', 'text/calendar'],
    multiple: false,
    receive: (incoming) => {
      if (incoming[0]) void loadFile(incoming[0]);
    },
  });

  const parsed = useMemo(() => parseIcs(icsText), [icsText]);
  const calendar = parsed.ok ? parsed.calendar : null;

  const filteredEvents = useMemo(() => {
    if (!calendar) return [];
    const q = query.trim().toLowerCase();
    if (!q) return calendar.events;
    return calendar.events.filter((ev) => {
      const haystack = [
        ev.summary,
        ev.location ?? '',
        ev.description ?? '',
        ev.organizer?.name ?? '',
        ev.organizer?.email ?? '',
        ...ev.attendees.flatMap((a) => [a.name ?? '', a.email]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [calendar, query]);

  const exportOutput = useMemo(() => {
    if (!calendar) return null;
    return exportCalendar(calendar, values.exportFormat);
  }, [calendar, values.exportFormat]);

  const built = useMemo(() => buildIcsFromDraft(draft), [draft]);

  async function handleFileInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) await loadFile(file);
  }

  function updateDraft<K extends keyof BuilderDraft>(key: K, value: BuilderDraft[K]) {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'startDate' && typeof value === 'string' && next.endDate < value) {
        next.endDate = value;
      }
      return next;
    });
  }

  return (
    <ToolLayout className="flex flex-col gap-4">
      {/* Top mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={s.modeLabel}
          hideLabel
          value={values.mode}
          onChange={(next) => set('mode', next)}
          options={MODE_OPTIONS}
        />
      </div>

      {values.mode === 'inspect' ? (
        <>
          {/* KPI summary strip */}
          <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
              <span className="label-caps text-ink-soft">{s.statEvents}</span>
              <p
                data-testid="ics-event-count"
                className="font-mono text-xl font-semibold tracking-tight text-ink tabular sm:text-2xl"
              >
                {calendar ? calendar.stats.eventCount : 0}
              </p>
              <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
                {calendar ? s.statRecurring(calendar.stats.recurringCount) : s.statNone}
              </p>
            </div>

            <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
              <span className="label-caps text-ink-soft">{s.statSpan}</span>
              <p className="font-mono text-base leading-tight font-semibold tracking-tight text-ink tabular sm:text-lg">
                {calendar
                  ? calendar.stats.earliestLabel === calendar.stats.latestLabel
                    ? calendar.stats.earliestLabel
                    : `${calendar.stats.earliestLabel} – ${calendar.stats.latestLabel}`
                  : s.statNone}
              </p>
              <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
                {calendar
                  ? calendar.stats.spanDays <= 1
                    ? s.statSpanSingle
                    : s.statSpanDays(calendar.stats.spanDays)
                  : s.statNone}
              </p>
            </div>

            <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
              <span className="label-caps text-ink-soft">{s.statAttendees}</span>
              <p className="font-mono text-xl font-semibold tracking-tight text-ink tabular sm:text-2xl">
                {calendar
                  ? s.statAttendeesValue(calendar.stats.attendeeCount, calendar.stats.alarmCount)
                  : s.statNone}
              </p>
              <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
                {calendar ? s.statAttendeesDetail(calendar.stats.alarmCount) : s.statNone}
              </p>
            </div>

            <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
              <span className="label-caps text-ink-soft">{s.statCalendar}</span>
              <p className="text-base leading-tight font-semibold tracking-tight break-words text-ink sm:text-lg">
                {calendar ? (calendar.name ?? s.statCalendarDefault) : s.statNone}
              </p>
              <p className="font-mono text-2xs leading-snug text-ink-faint tabular sm:text-xs">
                {calendar
                  ? s.statCalendarMethod(
                      calendar.method ?? s.statCalendarDefault,
                      calendar.timezoneCount,
                    )
                  : s.statNone}
              </p>
            </div>
          </div>

          {/* 2-column Inspect & Export workspace */}
          <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
            {/* Left column: Source + Export */}
            <div className="flex min-w-0 flex-col gap-4">
              <Pane
                title={s.sourcePane}
                actions={
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".ics,.ical,text/calendar"
                      onChange={handleFileInputChange}
                      className="sr-only"
                      aria-label={s.uploadFile}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<FileUp aria-hidden="true" />}
                      onClick={() => fileInputRef.current?.click()}
                      title={s.uploadFileHint}
                    >
                      {s.uploadFile}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 aria-hidden="true" />}
                      disabled={icsText.length === 0}
                      onClick={() => {
                        setIcsText('');
                        setFileError(null);
                      }}
                    >
                      {s.clear}
                    </Button>
                  </div>
                }
              >
                <div className="flex min-w-0 flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-ink-faint">{s.samplesLabel}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Sparkles aria-hidden="true" />}
                      onClick={() => {
                        setIcsText(s.sampleSprintText);
                        setSourceStem('product-sprint-14');
                        setFileError(null);
                      }}
                    >
                      {s.sampleSprint}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setIcsText(s.sampleInviteText);
                        setSourceStem('architecture-review');
                        setFileError(null);
                      }}
                    >
                      {s.sampleInvite}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setIcsText(s.sampleHolidaysText);
                        setSourceStem('company-offsite');
                        setFileError(null);
                      }}
                    >
                      {s.sampleHolidays}
                    </Button>
                  </div>

                  {fileError ? (
                    <Notice tone="danger" role="alert">
                      {fileError}
                    </Notice>
                  ) : null}

                  <TextArea
                    label={s.inputLabel}
                    hideLabel
                    value={icsText}
                    onChange={(next) => {
                      setIcsText(next);
                      setFileError(null);
                    }}
                    placeholder={s.inputPlaceholder}
                    rows={12}
                    mono
                  />
                </div>
              </Pane>

              <Pane
                title={s.exportPane}
                actions={
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CopyButton
                      text={exportOutput?.content ?? ''}
                      label={s.copy}
                      what={s.copyWhat}
                      disabled={!exportOutput}
                    />
                    <DownloadButton
                      filename={`${sourceStem}.${exportOutput?.extension ?? 'csv'}`}
                      content={exportOutput?.content ?? ''}
                      type={exportOutput?.mimeType ?? 'text/plain'}
                      label={s.download}
                      what={s.downloadWhat(exportOutput?.extension ?? 'csv')}
                      variant="primary"
                      disabled={!exportOutput}
                    />
                  </div>
                }
              >
                <div className="flex min-w-0 flex-col gap-3">
                  <Segmented
                    label={s.exportFormatLabel}
                    value={values.exportFormat}
                    onChange={(next) => set('exportFormat', next)}
                    options={EXPORT_OPTIONS}
                  />
                  {exportOutput ? (
                    <pre
                      data-testid="ics-export-output"
                      tabIndex={0}
                      role="region"
                      aria-label={s.exportOutputAria}
                      className="max-h-72 overflow-auto rounded-md border border-line bg-sunken/50 p-3 font-mono text-xs leading-relaxed text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {exportOutput.content}
                    </pre>
                  ) : (
                    <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
                  )}
                </div>
              </Pane>
            </div>

            {/* Right column: Structured event timeline */}
            <Pane
              title={s.eventsPane}
              actions={
                calendar ? (
                  <Badge tone="info">
                    {filteredEvents.length}/{calendar.events.length}
                  </Badge>
                ) : null
              }
            >
              <div className="flex min-w-0 flex-col gap-3">
                {!parsed.ok ? (
                  <Notice tone="danger" role="alert">
                    {parsed.error}
                  </Notice>
                ) : (
                  <>
                    {calendar && calendar.events.length > 1 ? (
                      <TextInput
                        label={s.searchLabel}
                        hideLabel
                        value={query}
                        onChange={setQuery}
                        placeholder={s.searchPlaceholder}
                      />
                    ) : null}

                    {filteredEvents.length > 0 ? (
                      <div className="flex flex-col gap-3">
                        {filteredEvents.map((ev, idx) => (
                          <EventCard
                            key={`${ev.uid || ev.summary}-${idx}`}
                            event={ev}
                            calName={calendar?.name}
                            method={calendar?.method}
                          />
                        ))}
                      </div>
                    ) : (
                      <EmptyState title={s.emptyFilterTitle}>{s.emptyFilterText}</EmptyState>
                    )}
                  </>
                )}
              </div>
            </Pane>
          </div>
        </>
      ) : (
        /* Create .ics Event Builder Mode */
        <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
          <Pane title={s.builderPane}>
            <div className="flex min-w-0 flex-col gap-3.5">
              <TextInput
                label={s.fieldSummary}
                value={draft.summary}
                onChange={(v) => updateDraft('summary', v)}
                placeholder={s.fieldSummaryPlaceholder}
              />

              <Toggle
                label={s.fieldAllDay}
                checked={draft.allDay}
                onChange={(v) => updateDraft('allDay', v)}
              />

              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-soft">
                  <span>{s.fieldStartDate}</span>
                  <input
                    type="date"
                    value={draft.startDate}
                    onChange={(e) => updateDraft('startDate', e.target.value)}
                    className="h-9 rounded-md border border-field bg-surface px-2.5 font-mono text-sm text-ink focus:border-accent focus:outline-none max-sm:h-11"
                  />
                </label>

                {!draft.allDay ? (
                  <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-soft">
                    <span>{s.fieldStartTime}</span>
                    <input
                      type="time"
                      value={draft.startTime}
                      onChange={(e) => updateDraft('startTime', e.target.value)}
                      className="h-9 rounded-md border border-field bg-surface px-2.5 font-mono text-sm text-ink focus:border-accent focus:outline-none max-sm:h-11"
                    />
                  </label>
                ) : null}

                <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-soft">
                  <span>{s.fieldEndDate}</span>
                  <input
                    type="date"
                    value={draft.endDate}
                    onChange={(e) => updateDraft('endDate', e.target.value)}
                    className="h-9 rounded-md border border-field bg-surface px-2.5 font-mono text-sm text-ink focus:border-accent focus:outline-none max-sm:h-11"
                  />
                </label>

                {!draft.allDay ? (
                  <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-soft">
                    <span>{s.fieldEndTime}</span>
                    <input
                      type="time"
                      value={draft.endTime}
                      onChange={(e) => updateDraft('endTime', e.target.value)}
                      className="h-9 rounded-md border border-field bg-surface px-2.5 font-mono text-sm text-ink focus:border-accent focus:outline-none max-sm:h-11"
                    />
                  </label>
                ) : null}
              </div>

              {!draft.allDay ? (
                <Select
                  label={s.fieldTimezone}
                  value={draft.timezone}
                  onChange={(v) => updateDraft('timezone', v)}
                  options={TIMEZONE_OPTIONS}
                />
              ) : null}

              <TextInput
                label={s.fieldLocation}
                value={draft.location}
                onChange={(v) => updateDraft('location', v)}
                placeholder={s.fieldLocationPlaceholder}
              />

              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label={s.fieldRecurrence}
                  value={draft.repeat}
                  onChange={(v) => updateDraft('repeat', v)}
                  options={REPEAT_OPTIONS}
                />
                {draft.repeat !== 'NONE' ? (
                  <NumberInput
                    label={s.fieldRepeatCount}
                    value={draft.repeatCount}
                    min={2}
                    max={365}
                    step={1}
                    onChange={(v) => updateDraft('repeatCount', v)}
                  />
                ) : (
                  <Select
                    label={s.fieldReminder}
                    value={draft.reminder}
                    onChange={(v) => updateDraft('reminder', v)}
                    options={REMINDER_OPTIONS}
                  />
                )}
              </div>

              {draft.repeat !== 'NONE' ? (
                <Select
                  label={s.fieldReminder}
                  value={draft.reminder}
                  onChange={(v) => updateDraft('reminder', v)}
                  options={REMINDER_OPTIONS}
                />
              ) : null}

              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <TextInput
                  label={s.fieldOrganizer}
                  value={draft.organizer}
                  onChange={(v) => updateDraft('organizer', v)}
                  placeholder={s.fieldOrganizerPlaceholder}
                />
                <TextInput
                  label={s.fieldUrl}
                  value={draft.url}
                  onChange={(v) => updateDraft('url', v)}
                  placeholder={s.fieldUrlPlaceholder}
                />
              </div>

              <TextInput
                label={s.fieldAttendees}
                value={draft.attendees}
                onChange={(v) => updateDraft('attendees', v)}
                placeholder={s.fieldAttendeesPlaceholder}
              />

              <TextArea
                label={s.fieldDescription}
                value={draft.description}
                onChange={(v) => updateDraft('description', v)}
                placeholder={s.fieldDescriptionPlaceholder}
                rows={4}
              />
            </div>
          </Pane>

          <Pane
            title={s.generatedPane}
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Eye aria-hidden="true" />}
                  disabled={!built.ok}
                  onClick={() => {
                    if (!built.ok) return;
                    setIcsText(built.ics);
                    setSourceStem(slugifyFilename(draft.summary, 'event'));
                    set('mode', 'inspect');
                  }}
                >
                  {s.openInInspector}
                </Button>
                <CopyButton
                  text={built.ok ? built.ics : ''}
                  label={s.copy}
                  what={s.copyWhat}
                  disabled={!built.ok}
                />
                <DownloadButton
                  filename={`${slugifyFilename(draft.summary, 'event')}.ics`}
                  content={built.ok ? built.ics : ''}
                  type="text/calendar;charset=utf-8"
                  label={s.download}
                  what={s.downloadWhat('ics')}
                  variant="primary"
                  disabled={!built.ok}
                />
              </div>
            }
          >
            <div className="flex min-w-0 flex-col gap-3">
              {built.ok ? (
                <pre
                  data-testid="ics-built-output"
                  tabIndex={0}
                  role="region"
                  aria-label={s.generatedOutputAria}
                  className="max-h-[34rem] overflow-auto rounded-md border border-line bg-sunken/50 p-3 font-mono text-xs leading-relaxed text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {built.ics}
                </pre>
              ) : (
                <Notice tone="danger" role="alert">
                  {built.error}
                </Notice>
              )}
            </div>
          </Pane>
        </div>
      )}

      <Notice tone="info">
        <span className="inline-flex items-center gap-1.5">
          <Calendar className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{s.privacyNotice}</span>
        </span>
      </Notice>
    </ToolLayout>
  );
}
