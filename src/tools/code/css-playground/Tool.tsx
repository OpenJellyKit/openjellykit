'use client';

import { Eraser, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { readText } from '@/lib/files';
import {
  Card,
  CopyButton,
  DownloadButton,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  TextArea,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { buildDocument, checkCss, describeIssue, PREVIEW_WIDTHS } from './logic';
import { fields } from './options';
import { s } from './strings';

// Long enough that the frame is not rebuilt on every keystroke, short enough to feel live.
const PREVIEW_DELAY_MS = 250;

export default function CssPlayground() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const { checkText, checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [css, setCss] = useState<string>(s.sampleCss);
  const [refusal, setRefusal] = useState<unknown>(null);

  const settled = useDebouncedValue(css, PREVIEW_DELAY_MS);
  const preview = useMemo(() => buildDocument(values.page, settled, true), [values.page, settled]);
  const check = useMemo(() => checkCss(settled), [settled]);
  const frameWidth = PREVIEW_WIDTHS[values.width];

  /** Takes a text unless it is over the limit in meta.ts, and says so when it is. */
  function take(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setCss(next);
  }

  async function open(files: File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkTextFile(file);
    if (tooLarge) {
      setRefusal(tooLarge);
      return;
    }
    try {
      take(await readText(file));
    } catch {
      setRefusal(new ToolError(s.readFailed(file.name)));
    }
  }

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => {
              setCss(s.sampleCss);
              setRefusal(null);
            }}
          />
          <IconButton
            label={s.clearCss}
            icon={<Eraser aria-hidden="true" />}
            disabled={css === ''}
            onClick={() => {
              setCss('');
              setRefusal(null);
            }}
          />
        </div>
      </Card>

      {refusal ? <ErrorNotice error={refusal} /> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          title={s.cssPane}
          flush
          actions={
            <>
              <CopyButton text={css} what={s.copyCss} size="sm" disabled={css === ''} />
              <DownloadButton
                filename="styles.css"
                type="text/css"
                content={css}
                label={s.downloadCss}
                size="sm"
                variant="ghost"
                disabled={css === ''}
              />
            </>
          }
          footer={<span>{s.summary(check.lines, check.blocks)}</span>}
        >
          <TextArea
            label={s.cssLabel}
            hideLabel
            bare
            rows={22}
            placeholder={s.cssPlaceholder}
            value={css}
            onChange={take}
          />
        </Pane>

        <Pane
          title={s.previewPane}
          flush
          actions={
            <DownloadButton
              filename="preview.html"
              type="text/html"
              content={() => buildDocument(values.page, css, false)}
              label={s.downloadPage}
              size="sm"
              variant="ghost"
            />
          }
        >
          <div className="h-full min-h-[28rem] overflow-x-auto bg-sunken/40">
            {/* Without allow-same-origin the frame has an opaque origin and cannot touch
                this page; without allow-forms the sample form cannot submit. Scripts are
                refused by the document's own policy (PREVIEW_POLICY) rather than by the
                sandbox, because a script-less sandbox makes Chromium log an error whenever
                developer tooling inspects the frame. */}
            <iframe
              sandbox="allow-scripts"
              title={s.previewTitle}
              srcDoc={preview}
              className="mx-auto block h-[28rem] border-0 bg-surface lg:h-full lg:min-h-[28rem]"
              style={{ width: frameWidth === null ? '100%' : `${frameWidth}px` }}
            />
          </div>
        </Pane>
      </div>

      {settled === '' ? <Notice tone="info">{s.noCss}</Notice> : null}

      {check.issueCount > 0 ? (
        <Notice tone="warn" role="status" title={s.issuesTitle(check.issueCount)}>
          <ul className="list-disc space-y-0.5 pl-5 font-mono text-sm">
            {check.issues.map((issue, index) => (
              <li key={`${issue.kind}-${issue.line}-${index}`}>{describeIssue(issue)}</li>
            ))}
          </ul>
          {check.issueCount > check.issues.length ? (
            <p className="mt-1">{s.moreIssues(check.issueCount - check.issues.length)}</p>
          ) : null}
        </Notice>
      ) : null}

      <Dropzone
        compact
        accept={runtime?.files?.accept}
        onFiles={(files) => void open(files)}
        title={s.openFile}
        hint={s.openFileHint}
      />
    </ToolLayout>
  );
}
