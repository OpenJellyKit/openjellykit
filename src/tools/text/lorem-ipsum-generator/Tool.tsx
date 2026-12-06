'use client';

import { RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Button,
  CopyButton,
  DownloadButton,
  ErrorNotice,
  FieldsForm,
  LazyResultBar,
  StandingResult,
  Pane,
  preloadResultBar,
  TextArea,
  ToolLayout,
  useFieldValues,
  useRunShortcut,
  useToolRuntime,
} from '@/ui';
import { formatBlocks, generateBlocks, measure } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * The generator shell shows a value as a single monospaced line, which suits
 * ids and passwords but not paragraphs, so this tool lays out its own result:
 * a prose text area that keeps the paragraph breaks. Under it is the result
 * bar every tool has: Save, Copy and, where the browser can, Share.
 */

type Outcome = { ok: true; text: string; summary: string } | { ok: false; error: unknown };

const FILENAME = { plain: 'lorem-ipsum.txt', html: 'lorem-ipsum.html', markdown: 'lorem-ipsum.md' };
const MIME = { plain: 'text/plain', html: 'text/html', markdown: 'text/markdown' };

export default function LoremIpsumGenerator() {
  const { values, set } = useFieldValues(fields);
  const runtime = useToolRuntime();
  const [round, setRound] = useState(0);

  const outcome = useMemo<Outcome>(() => {
    void round;
    try {
      const blocks = generateBlocks(values);
      const { words, characters } = measure(blocks);
      return {
        ok: true,
        text: formatBlocks(blocks, values.format),
        summary: s.summary(words, characters),
      };
    } catch (error) {
      return { ok: false, error };
    }
  }, [values, round]);

  const text = outcome.ok ? outcome.text : '';

  function regenerate() {
    // Asked for by hand: the bar that holds the result is worth fetching now.
    preloadResultBar();
    setRound((current) => current + 1);
  }
  const runKeys = useRunShortcut(regenerate);

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
      <Pane title={s.options}>
        <div className="flex flex-col gap-4">
          <FieldsForm
            fields={fields}
            values={values}
            onChange={(key, value) => {
              preloadResultBar();
              set(key, value);
            }}
            layout="stack"
          />
          <Button
            // Once there is text, saving it is the one filled button on the page.
            variant={text ? 'secondary' : 'primary'}
            size="lg"
            icon={<RefreshCw aria-hidden="true" />}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            title={runKeys ? s.withShortcut(s.generate, runKeys) : undefined}
            onClick={regenerate}
            className="w-full"
          >
            {s.generate}
          </Button>
        </div>
      </Pane>

      <div className="flex min-w-0 flex-col gap-4">
        <Pane title={s.result} flush>
          {outcome.ok ? (
            <TextArea
              label={s.resultLabel}
              hideLabel
              bare
              readOnly
              mono={values.format !== 'plain'}
              value={text}
              className="h-96"
            />
          ) : (
            <div className="p-3">
              <ErrorNotice error={outcome.error} />
            </div>
          )}
        </Pane>

        {outcome.ok && text ? (
          <LazyResultBar
            status="done"
            label={s.resultBar}
            headline={s.generated}
            detail={outcome.summary}
            text={{
              value: text,
              filename: FILENAME[values.format],
              mime: MIME[values.format],
              copyLabel: s.copy,
            }}
            next={runtime?.next}
            // The first text is there on arrival: it has these until the
            // bar's code is fetched.
            fallback={
              <StandingResult
                headline={s.generated}
                detail={outcome.summary}
                name={FILENAME[values.format]}
              >
                <DownloadButton
                  filename={FILENAME[values.format]}
                  type={MIME[values.format]}
                  content={text}
                  label={s.save}
                  variant="primary"
                  size="lg"
                />
                <CopyButton text={text} label={s.copy} size="lg" />
              </StandingResult>
            }
          />
        ) : null}
      </div>

      <p role="status" className="sr-only">
        {outcome.ok ? outcome.summary : ''}
      </p>
    </ToolLayout>
  );
}
