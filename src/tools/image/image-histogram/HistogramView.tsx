'use client';

import { useMemo } from 'react';
import { channelStats, type FileHistogram } from '@/engines/image-tone';
import type { Readout as ReadoutData } from '@/lib/readout';
import {
  Button,
  DownloadButton,
  ErrorNotice,
  FieldsForm,
  Pane,
  Readout,
  useFieldValues,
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

export default function HistogramView({
  result,
  name,
  onClear,
}: {
  result: FileHistogram;
  name: string;
  onClear: () => void;
}) {
  const { values, set } = useFieldValues(fields);

  const report = useMemo((): { readout: ReadoutData } | { error: unknown } => {
    try {
      return { readout: buildReadout(result.histogram, result) };
    } catch (error) {
      return { error };
    }
  }, [result]);

  // Memoize stats across all 4 channels so toggling linear/log scale never recomputes them.
  const statsByChannel = useMemo(
    () => ({
      luma: channelStats(result.histogram.luma),
      red: channelStats(result.histogram.red),
      green: channelStats(result.histogram.green),
      blue: channelStats(result.histogram.blue),
    }),
    [result],
  );

  if ('error' in report) return <ErrorNotice error={report.error} />;

  const scaleName = values.scale === 'log' ? s.logarithmicWord : s.linearWord;

  return (
    <div className="flex flex-col gap-4">
      <Pane
        title={s.histogramsTitle}
        actions={
          <DownloadButton
            filename={csvName(name)}
            content={() => histogramCsv(result.histogram)}
            type="text/csv"
            label={s.downloadCsv}
            size="sm"
          />
        }
      >
        <div className="flex flex-col gap-4">
          <FieldsForm fields={fields} values={values} onChange={(key, value) => set(key, value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            {CHANNELS.map((key) => {
              const bins = result.histogram[key];
              const stats = statsByChannel[key];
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
        <Button variant="secondary" onClick={onClear}>
          {s.clear}
        </Button>
      </div>
    </div>
  );
}
