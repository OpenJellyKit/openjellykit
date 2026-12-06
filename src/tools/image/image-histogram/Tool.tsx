'use client';

import { BarChart3 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { channelStats, fileHistogram, type FileHistogram } from '@/engines/image-tone';
import { isAbortError } from '@/lib/errors';
import type { Readout as ReadoutData } from '@/lib/readout';
import {
  Button,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  buildReadout,
  channelName,
  CHANNELS,
  csvName,
  histogramCsv,
  histogramPath,
  PLOT_HEIGHT,
  type ChannelKey,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/** Colours of the channel plots: data, not theme. Luminance follows the text colour. */
const FILL: Record<ChannelKey, string> = {
  luma: 'currentColor',
  red: '#e5484d',
  green: '#30a46c',
  blue: '#3e63dd',
};

type State =
  | { status: 'empty' }
  | { status: 'reading' }
  | { status: 'done'; result: FileHistogram; name: string }
  | { status: 'failed'; error: unknown };

export default function ImageHistogram() {
  const runtime = useToolRuntime();
  const { checkFile, warnFile } = useInputLimits();
  const { values, set } = useFieldValues(fields);
  const [state, setState] = useState<State>({ status: 'empty' });
  const [warning, setWarning] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function take(files: File[]) {
    const file = files[0];
    if (!file) return;
    controller.current?.abort();
    const refusal = checkFile(file);
    if (refusal) {
      setWarning(null);
      setState({ status: 'failed', error: refusal });
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setWarning(warnFile(file));
    setState({ status: 'reading' });
    try {
      const result = await fileHistogram(file, abort.signal);
      if (!abort.signal.aborted) setState({ status: 'done', result, name: file.name });
    } catch (error) {
      if (!abort.signal.aborted && !isAbortError(error)) setState({ status: 'failed', error });
    }
  }

  function clear() {
    controller.current?.abort();
    setWarning(null);
    setState({ status: 'empty' });
  }

  const done = state.status === 'done' ? state : null;
  const report = useMemo((): { readout: ReadoutData } | { error: unknown } | null => {
    if (!done) return null;
    try {
      return { readout: buildReadout(done.result.histogram, done.result) };
    } catch (error) {
      return { error };
    }
  }, [done]);

  const scaleName = values.scale === 'log' ? s.logarithmicWord : s.linearWord;

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept ?? []}
        multiple={false}
        onFiles={(files) => void take(files)}
        title={s.dropTitle}
        compact={state.status !== 'empty'}
      />
      {warning ? (
        <Notice tone="warn" role="status">
          {warning}
        </Notice>
      ) : null}
      {state.status === 'empty' ? (
        <EmptyState icon={<BarChart3 aria-hidden="true" />} title={s.emptyTitle}>
          {s.emptyText}
        </EmptyState>
      ) : null}
      {state.status === 'reading' ? <ProgressBar value={null} label={s.reading} /> : null}
      {state.status === 'failed' ? <ErrorNotice error={state.error} /> : null}
      {report && 'error' in report ? <ErrorNotice error={report.error} /> : null}
      {done && report && 'readout' in report ? (
        <div className="flex flex-col gap-4">
          <Pane
            title={s.histogramsTitle}
            actions={
              <DownloadButton
                filename={csvName(done.name)}
                content={() => histogramCsv(done.result.histogram)}
                type="text/csv"
                label={s.downloadCsv}
                size="sm"
              />
            }
          >
            <div className="flex flex-col gap-4">
              <FieldsForm
                fields={fields}
                values={values}
                onChange={(key, value) => set(key, value)}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                {CHANNELS.map((key) => {
                  const bins = done.result.histogram[key];
                  const stats = channelStats(bins);
                  return (
                    <figure key={key} className="m-0 flex min-w-0 flex-col gap-1">
                      <figcaption className="text-sm font-medium text-ink">
                        {channelName(key)}
                      </figcaption>
                      <svg
                        role="img"
                        aria-label={s.histogramAlt(
                          channelName(key),
                          stats.mean,
                          stats.median,
                          scaleName,
                        )}
                        viewBox={`0 0 256 ${PLOT_HEIGHT}`}
                        preserveAspectRatio="none"
                        className="h-28 w-full rounded-md border border-line bg-sunken text-ink-soft"
                      >
                        <path
                          d={histogramPath(bins, values.scale)}
                          fill={FILL[key]}
                          fillOpacity={key === 'luma' ? 0.7 : 0.85}
                        />
                      </svg>
                      <div
                        aria-hidden="true"
                        className="flex justify-between font-mono text-xs text-ink-faint tabular"
                      >
                        <span>{s.shadowsEnd}</span>
                        <span>{s.highlightsEnd}</span>
                      </div>
                    </figure>
                  );
                })}
              </div>
            </div>
          </Pane>
          <Readout data={report.readout} />
          <div>
            <Button variant="secondary" onClick={clear}>
              {s.clear}
            </Button>
          </div>
        </div>
      ) : null}
    </ToolLayout>
  );
}
