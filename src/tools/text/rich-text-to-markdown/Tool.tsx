'use client';

import { ClipboardPaste, Eraser, Sparkles } from 'lucide-react';
import { type ClipboardEvent, type DragEvent, useMemo, useState } from 'react';
import type { ToolError } from '@/lib/errors';
import {
  Card,
  CopyButton,
  DownloadButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
} from '@/ui';
import { convertPasted, type Pasted } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A text area receives only plain text from a paste, so this tool reads the
 * clipboard's HTML in the paste (or drop) event itself. Nothing is rendered:
 * the HTML is parsed into an inert document, sanitised and converted, and the
 * box shows the clipboard's plain text so the person can see what arrived.
 */

type Source = { pasted: Pasted; shown: string; edited: boolean };

const EMPTY: Source = { pasted: { kind: 'text', text: '' }, shown: '', edited: false };

export default function RichTextToMarkdown() {
  const { values, set } = useFieldValues(fields);
  const { checkText } = useInputLimits();
  const [source, setSource] = useState<Source>(EMPTY);
  const [refusal, setRefusal] = useState<ToolError | null>(null);

  function takeHtml(html: string, text: string) {
    const tooLarge = checkText(html);
    setRefusal(tooLarge);
    if (!tooLarge) setSource({ pasted: { kind: 'html', html }, shown: text, edited: false });
  }

  function takeTyped(text: string) {
    const tooLarge = checkText(text);
    setRefusal(tooLarge);
    if (!tooLarge)
      setSource((current) => ({
        pasted: { kind: 'text', text },
        shown: text,
        edited: current.pasted.kind === 'html',
      }));
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const html = event.clipboardData.getData('text/html');
    if (!html) return; // Plain text: the text area takes it and onChange converts it.
    event.preventDefault();
    takeHtml(html, event.clipboardData.getData('text/plain'));
  }

  function onDrop(event: DragEvent<HTMLTextAreaElement>) {
    const html = event.dataTransfer.getData('text/html');
    if (!html) return;
    event.preventDefault();
    takeHtml(html, event.dataTransfer.getData('text/plain'));
  }

  const job = useMemo(() => ({ pasted: source.pasted, values }), [source.pasted, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      const empty =
        current.pasted.kind === 'html' ? !current.pasted.html.trim() : !current.pasted.text.trim();
      return empty ? null : convertPasted(current.pasted, current.values, signal);
    },
    120,
  );

  const hasInput = source.shown !== '' || source.pasted.kind === 'html';
  const result = outcome?.ok ? outcome.value : null;
  const markdown = result?.markdown ?? '';
  // After an edit, the notice about the edit says more than the one about plain text.
  const notes = (result?.notes ?? []).filter((note) => !(source.edited && note === s.plainOnly));

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => takeHtml(s.sampleHtml, s.sampleText)}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setSource(EMPTY);
              setRefusal(null);
            }}
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          title={s.pasteTitle}
          flush
          footer={
            hasInput ? (
              <span>{source.pasted.kind === 'html' ? s.formatted : s.plainSource}</span>
            ) : null
          }
        >
          <TextArea
            label={s.pasteLabel}
            hideLabel
            bare
            mono={false}
            value={source.shown}
            onChange={takeTyped}
            onPaste={onPaste}
            onDrop={onDrop}
            placeholder={s.pastePlaceholder}
            className="h-56 lg:h-80"
          />
        </Pane>
        <Pane
          title={s.outputTitle}
          flush
          actions={
            <div className="flex items-center gap-1">
              <CopyButton text={markdown} what={s.outputLabel} disabled={!markdown} />
              <DownloadButton
                filename="converted.md"
                content={markdown}
                type="text/markdown"
                disabled={!markdown}
              />
            </div>
          }
        >
          {pending && hasInput ? (
            <div className="px-3 pt-3">
              <ProgressBar label={s.converting} />
            </div>
          ) : null}
          {outcome && !outcome.ok ? (
            <div className="p-3">
              <ErrorNotice error={outcome.error} />
            </div>
          ) : markdown ? (
            <TextArea
              label={s.outputLabel}
              hideLabel
              bare
              readOnly
              value={markdown}
              className="h-56 lg:h-80"
            />
          ) : (
            <EmptyState icon={<ClipboardPaste aria-hidden="true" />} title={s.emptyTitle}>
              {s.emptyText}
            </EmptyState>
          )}
        </Pane>
      </div>

      {refusal ? <ErrorNotice error={refusal} /> : null}
      {source.edited ? (
        <Notice tone="info" role="status">
          {s.edited}
        </Notice>
      ) : null}
      {notes.length > 0 ? (
        <Notice tone="warn" role="status">
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </Notice>
      ) : null}
    </ToolLayout>
  );
}
