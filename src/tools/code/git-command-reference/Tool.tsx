'use client';

import { ChevronRight, SearchX } from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Card,
  CopyButton,
  EmptyState,
  FieldsForm,
  Notice,
  TextInput,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import type { GroupId } from './commands';
import { groupCommands, groupOpen, searchCommands } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function GitCommandReference() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const [query, setQuery] = useState('');
  const matches = searchCommands(query, values.group);
  const groups = groupCommands(matches);
  const narrowed = query.trim() !== '' || values.group !== 'all';
  // What the person opened or closed holds for the list they did it in; a new search or task
  // starts from that list's defaults.
  const view = `${values.group}\n${query.trim()}`;
  const [toggles, setToggles] = useState<{
    view: string;
    open: Partial<Record<GroupId, boolean>>;
  }>({ view, open: {} });
  const toggled = toggles.view === view ? toggles.open : {};

  return (
    <ToolLayout>
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        <TextInput
          label={s.search}
          value={query}
          onChange={setQuery}
          placeholder={s.searchPlaceholder}
          type="search"
          className="min-w-0 flex-1"
        />
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
      </Card>
      <p role="status" className="text-sm text-ink-soft">
        {s.showing(matches.length)}
      </p>
      {groups.length === 0 ? (
        <EmptyState icon={<SearchX aria-hidden="true" />} title={s.noMatchTitle}>
          {s.noMatchText(query.trim())}
        </EmptyState>
      ) : (
        <>
          <Notice tone="info">{s.placeholders}</Notice>
          {groups.map((group, index) => {
            const open = groupOpen(index, narrowed, toggled[group.id]);
            return (
              <details
                key={group.id}
                open={open}
                onToggle={(event) => {
                  const now = event.currentTarget.open;
                  if (now === open) return;
                  setToggles({ view, open: { ...toggled, [group.id]: now } });
                }}
                className="group rounded-lg border border-line bg-surface"
              >
                <summary className="flex items-center gap-2 rounded-lg px-3 py-2.5 hover:bg-sunken/60">
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-ink-faint transition-transform duration-100 group-open:rotate-90"
                  />
                  <h2 className="text-base font-semibold text-ink">{group.label}</h2>
                  <span className="ml-auto text-sm text-ink-soft">
                    {s.showing(group.commands.length)}
                  </span>
                </summary>
                {open ? (
                  <ul className="divide-y divide-line border-t border-line">
                    {group.commands.map((entry) => (
                      <li key={entry.command} className="flex items-start gap-3 px-3 py-2.5">
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <code className="font-mono text-[13px] break-all text-ink">
                            {entry.command}
                          </code>
                          <p className="text-sm text-ink-soft">{entry.summary}</p>
                          {entry.caution === 'rewrites' ? (
                            <p className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                              <Badge tone="warn">{s.rewrites}</Badge>
                              {s.rewritesHint}
                            </p>
                          ) : entry.caution === 'destructive' ? (
                            <p className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                              <Badge tone="danger">{s.destructive}</Badge>
                              {s.destructiveHint}
                            </p>
                          ) : null}
                        </div>
                        <CopyButton text={entry.command} what={s.copyCommand(entry.command)} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </details>
            );
          })}
        </>
      )}
    </ToolLayout>
  );
}
