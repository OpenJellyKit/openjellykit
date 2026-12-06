'use client';

import { FolderOpen } from 'lucide-react';
import { useMemo, useState, type RefObject } from 'react';
import { formatAddresses, type EmailMessage, type MailboxEntry } from '@/engines/email-message';
import { formatBytes } from '@/lib/format';
import { Button, EmptyState, ErrorNotice, Pane, ProgressBar, TextInput } from '@/ui';
import { filterEntries, formatSent } from './logic';
import { MessageView } from './MessageView';
import { s } from './strings';

const PAGE_ROWS = 300;

export type Selection =
  | { entry: MailboxEntry; status: 'loading' }
  | { entry: MailboxEntry; status: 'error'; error: unknown }
  | { entry: MailboxEntry; status: 'ready'; message: EmailMessage };

export function MailboxView({
  entries,
  fileName,
  selection,
  headingRef,
  onOpenEntry,
}: {
  entries: MailboxEntry[];
  fileName: string;
  selection: Selection | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onOpenEntry: (entry: MailboxEntry) => void;
}) {
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(PAGE_ROWS);
  const visible = useMemo(() => filterEntries(entries, filter), [entries, filter]);

  return (
    <>
      <Pane
        title={s.mailbox}
        flush
        footer={
          visible.length > 0 ? s.showingOf(Math.min(limit, visible.length), visible.length) : null
        }
      >
        <div className="border-b border-line p-3">
          <p className="mb-3 text-sm text-ink">{s.messagesFound(entries.length)}</p>
          <TextInput
            label={s.filter}
            value={filter}
            placeholder={s.filterPlaceholder}
            onChange={(next) => {
              setFilter(next);
              setLimit(PAGE_ROWS);
            }}
          />
        </div>
        {visible.length === 0 ? (
          <p className="p-4 text-sm text-ink-soft">{s.noMatches}</p>
        ) : (
          <EntryTable
            rows={visible.slice(0, limit)}
            selected={selection?.entry ?? null}
            onOpen={onOpenEntry}
          />
        )}
        {visible.length > limit ? (
          <div className="border-t border-line p-3">
            <Button size="sm" onClick={() => setLimit((current) => current + PAGE_ROWS)}>
              {s.showMore(Math.min(PAGE_ROWS, visible.length - limit))}
            </Button>
          </div>
        ) : null}
      </Pane>
      <SelectedMessage selection={selection} fileName={fileName} headingRef={headingRef} />
    </>
  );
}

function SelectedMessage({
  selection,
  fileName,
  headingRef,
}: {
  selection: Selection | null;
  fileName: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  if (selection?.status === 'ready') {
    return (
      <MessageView
        key={selection.entry.index}
        message={selection.message}
        fileName={fileName}
        headingRef={headingRef}
      />
    );
  }
  return (
    <Pane title={s.message}>
      {selection === null ? (
        <EmptyState icon={<FolderOpen aria-hidden="true" />} title={s.pickMessage} />
      ) : selection.status === 'loading' ? (
        <ProgressBar label={s.openingMessage} />
      ) : (
        <ErrorNotice error={selection.error} />
      )}
    </Pane>
  );
}

function EntryTable({
  rows,
  selected,
  onOpen,
}: {
  rows: MailboxEntry[];
  selected: MailboxEntry | null;
  onOpen: (entry: MailboxEntry) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-sunken text-left text-xs text-ink-soft">
          <tr>
            <th scope="col" className="hidden px-3 py-2 font-medium sm:table-cell">
              {s.colDate}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {s.colFrom}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {s.colSubject}
            </th>
            <th scope="col" className="hidden px-3 py-2 text-right font-medium md:table-cell">
              {s.colSize}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              <span className="sr-only">{s.colAction}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((entry) => {
            const isSelected = selected?.index === entry.index;
            const subject = entry.subject?.trim() || s.noSubject;
            const from = formatAddresses(entry.from);
            return (
              <tr
                key={entry.index}
                className={isSelected ? 'bg-accent-soft' : 'border-t border-line'}
              >
                <td className="hidden px-3 py-1.5 whitespace-nowrap tabular-nums sm:table-cell">
                  {entry.date ? formatSent(entry.date) : (entry.dateText ?? s.noDate)}
                </td>
                <td className="max-w-32 truncate px-3 py-1.5 sm:max-w-48" title={from}>
                  {from || s.noSender}
                </td>
                <th scope="row" className="max-w-0 px-3 py-1.5 text-left font-normal">
                  <span className="block truncate" title={subject}>
                    {subject}
                  </span>
                </th>
                <td className="hidden px-3 py-1.5 text-right whitespace-nowrap tabular-nums md:table-cell">
                  {formatBytes(entry.size)}
                </td>
                <td className="px-3 py-1 text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={s.openMessage(subject)}
                    aria-pressed={isSelected}
                    onClick={() => onOpen(entry)}
                  >
                    {s.open}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
