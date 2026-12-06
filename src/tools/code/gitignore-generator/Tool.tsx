'use client';

import { ListChecks } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Button,
  CopyButton,
  DownloadButton,
  EmptyState,
  LazyResultBar,
  StandingResult,
  Notice,
  Pane,
  preloadResultBar,
  TextArea,
  TextInput,
  Toggle,
  ToolLayout,
  useFieldValues,
  useToolRuntime,
} from '@/ui';
import { buildGitignore, filterTemplates } from './logic';
import { fields } from './options';
import { s } from './strings';
import { GROUPS, TEMPLATES } from './templates';

export default function GitignoreGenerator() {
  const { values, set, patch } = useFieldValues(fields, { persist: 'hash' });
  const runtime = useToolRuntime();
  const [query, setQuery] = useState('');
  const flags = values as unknown as Record<string, boolean | string>;

  const selected = TEMPLATES.filter((template) => flags[template.id] === true).map(
    (template) => template.id,
  );
  const selectedKey = selected.join(',');
  const result = useMemo(
    () => buildGitignore(selectedKey ? selectedKey.split(',') : [], values.custom),
    [selectedKey, values.custom],
  );
  const visible = filterTemplates(query);
  const summary = s.summary(result.sections, result.patterns, result.removed);

  function clearAll() {
    patch(Object.fromEntries(TEMPLATES.map((template) => [template.id, false])));
  }

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
      <Pane
        title={s.templates}
        actions={
          <Button variant="ghost" size="sm" onClick={clearAll} disabled={selected.length === 0}>
            {s.clearAll}
          </Button>
        }
      >
        <div className="flex flex-col gap-5">
          <TextInput
            label={s.filter}
            value={query}
            onChange={setQuery}
            placeholder={s.filterPlaceholder}
            type="search"
          />
          {visible.length === 0 ? (
            <Notice tone="info" role="status">
              {s.noMatch(query.trim())}
            </Notice>
          ) : null}
          {GROUPS.map((group) => {
            const members = visible.filter((template) => template.group === group.id);
            if (members.length === 0) return null;
            return (
              <fieldset key={group.id} className="flex min-w-0 flex-col gap-1">
                <legend className="label-caps mb-1 text-ink-soft">{group.label}</legend>
                <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                  {members.map((template) => (
                    <Toggle
                      key={template.id}
                      label={template.label}
                      checked={flags[template.id] === true}
                      onChange={(checked) => {
                        // A template was picked: the bar that holds the file is fetched now.
                        preloadResultBar();
                        patch({ [template.id]: checked });
                      }}
                    />
                  ))}
                </div>
              </fieldset>
            );
          })}
          <TextArea
            label={s.custom}
            hint={s.customHelp}
            value={values.custom}
            onChange={(next) => set('custom', next)}
            placeholder={s.customPlaceholder}
            maxLength={20_000}
            rows={4}
          />
        </div>
      </Pane>
      <div className="flex min-w-0 flex-col gap-4">
        <Pane title={s.result} flush>
          {result.text ? (
            <TextArea
              label={s.resultLabel}
              hideLabel
              bare
              readOnly
              value={result.text}
              className="h-[32rem]"
            />
          ) : (
            <EmptyState icon={<ListChecks aria-hidden="true" />} title={s.emptyTitle}>
              {s.emptyText}
            </EmptyState>
          )}
        </Pane>
        {result.text ? (
          <LazyResultBar
            status="done"
            label={s.resultBar}
            headline={s.ready}
            detail={summary}
            text={{ value: result.text, filename: '.gitignore', copyLabel: s.copyFile }}
            next={runtime?.next}
            // A link can open the tool with templates already picked: the
            // file has these until the bar's code is fetched.
            fallback={
              <StandingResult headline={s.ready} detail={summary} name=".gitignore">
                <DownloadButton
                  filename=".gitignore"
                  content={result.text}
                  label={s.save}
                  variant="primary"
                  size="lg"
                />
                <CopyButton text={result.text} label={s.copy} what={s.copyFile} size="lg" />
              </StandingResult>
            }
          />
        ) : null}
      </div>
      <p role="status" className="sr-only">
        {result.text ? summary : ''}
      </p>
    </ToolLayout>
  );
}
