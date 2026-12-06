'use client';

import { Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Button,
  CopyButton,
  DownloadButton,
  ErrorNotice,
  IconButton,
  Notice,
  Pane,
  TextArea,
  TextInput,
  ToolLayout,
} from '@/ui';
import {
  buildRobots,
  describeVerdict,
  MAX_GROUPS,
  readGroups,
  testUrl,
  type GroupDraft,
} from './logic';
import { s } from './strings';

/*
 * The rules are a list of groups the person can add to and remove, which no
 * field type expresses, so this tool is composed from the UI kit. It has no
 * options a preset could set and takes no files, so it needs neither
 * useFieldValues nor useInputLimits; every text box has its own maxLength.
 */

type Draft = GroupDraft & { id: number };

let nextId = 1;
const draft = (agents: string, allow = '', disallow = ''): Draft => ({
  id: nextId++,
  agents,
  allow,
  disallow,
});

const sampleGroups = (): Draft[] => [
  draft(
    '*',
    s.sampleAllowAdmin,
    [s.sampleDisallowAdmin, s.sampleDisallowCart, s.sampleDisallowSearch].join('\n'),
  ),
];

function attempt<T>(run: () => T): { ok: true; value: T } | { ok: false; error: unknown } {
  try {
    return { ok: true, value: run() };
  } catch (error) {
    return { ok: false, error };
  }
}

export default function RobotsTxtGenerator() {
  const [groups, setGroups] = useState<Draft[]>(sampleGroups);
  const [sitemaps, setSitemaps] = useState(s.sampleSitemap);
  const [address, setAddress] = useState(s.sampleTestUrl);
  const [crawler, setCrawler] = useState(s.sampleTestAgent);

  const output = useMemo(() => attempt(() => buildRobots(groups, sitemaps)), [groups, sitemaps]);
  const verdict = useMemo(
    () => attempt(() => testUrl(readGroups(groups), crawler, address)),
    [groups, crawler, address],
  );

  function update(id: number, change: Partial<GroupDraft>) {
    setGroups((current) =>
      current.map((group) => (group.id === id ? { ...group, ...change } : group)),
    );
  }

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
      <Pane title={s.rulesTitle}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setGroups([draft('*')])}>
              {s.allowAll}
            </Button>
            <Button size="sm" onClick={() => setGroups([draft('*', '', '/')])}>
              {s.blockAll}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setGroups(sampleGroups());
                setSitemaps(s.sampleSitemap);
                setAddress(s.sampleTestUrl);
                setCrawler(s.sampleTestAgent);
              }}
            >
              {s.sample}
            </Button>
          </div>

          {groups.map((group, index) => (
            <div
              key={group.id}
              role="group"
              aria-label={s.groupTitle(index + 1)}
              className="flex flex-col gap-3 rounded-md border border-line p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-ink">{s.groupTitle(index + 1)}</p>
                {groups.length > 1 ? (
                  <IconButton
                    label={s.removeGroup(index + 1)}
                    icon={<X aria-hidden="true" />}
                    onClick={() =>
                      setGroups((current) => current.filter((item) => item.id !== group.id))
                    }
                  />
                ) : null}
              </div>
              <TextInput
                label={s.agents}
                hint={s.agentsHelp}
                mono
                maxLength={2000}
                value={group.agents}
                onChange={(agents) => update(group.id, { agents })}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <TextArea
                  label={s.disallow}
                  rows={4}
                  maxLength={20_000}
                  value={group.disallow}
                  onChange={(disallow) => update(group.id, { disallow })}
                />
                <TextArea
                  label={s.allow}
                  rows={4}
                  maxLength={20_000}
                  value={group.allow}
                  onChange={(allow) => update(group.id, { allow })}
                />
              </div>
              <p className="text-xs text-ink-faint">{s.pathsHelp}</p>
            </div>
          ))}

          <Button
            icon={<Plus aria-hidden="true" />}
            disabled={groups.length >= MAX_GROUPS}
            onClick={() => setGroups((current) => [...current, draft('')])}
          >
            {s.addGroup}
          </Button>

          <TextArea
            label={s.sitemaps}
            hint={s.sitemapsHelp}
            rows={2}
            maxLength={20_000}
            value={sitemaps}
            onChange={setSitemaps}
          />
        </div>
      </Pane>

      <div className="flex min-w-0 flex-col gap-4">
        <Pane
          title={s.resultTitle}
          flush
          actions={
            output.ok ? (
              <>
                <CopyButton text={output.value} variant="ghost" />
                <DownloadButton filename="robots.txt" content={output.value} type="text/plain" />
              </>
            ) : undefined
          }
        >
          {output.ok ? (
            <pre
              tabIndex={0}
              aria-label={s.resultTitle}
              className="max-h-96 scrollbar-slim overflow-auto p-3 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink"
            >
              {output.value}
            </pre>
          ) : (
            <div className="p-3">
              <ErrorNotice error={output.error} />
            </div>
          )}
        </Pane>

        <Pane title={s.testerTitle}>
          <div className="flex flex-col gap-3">
            <TextInput
              label={s.testUrl}
              mono
              inputMode="url"
              maxLength={4096}
              value={address}
              onChange={setAddress}
            />
            <TextInput
              label={s.testAgent}
              mono
              maxLength={200}
              value={crawler}
              onChange={setCrawler}
            />
            {!output.ok ? (
              <Notice tone="info">{s.testNeedsRules}</Notice>
            ) : verdict.ok ? (
              <Notice
                tone={verdict.value.allowed ? 'ok' : 'danger'}
                title={verdict.value.allowed ? s.allowed : s.blocked}
                role="status"
              >
                {describeVerdict(verdict.value)}
              </Notice>
            ) : (
              <ErrorNotice error={verdict.error} />
            )}
          </div>
        </Pane>
      </div>
    </ToolLayout>
  );
}
