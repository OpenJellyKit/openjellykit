'use client';

import { useMemo } from 'react';
import type { Readout as ReadoutData } from '@/lib/readout';
import { readoutText } from '@/lib/summary';
import { s } from '@/strings/shells/inspector';
import {
  CopyButton,
  DownloadButton,
  LazyResultBar,
  Readout,
  StandingResult,
  type NextTool,
} from '@/ui';

export function InspectorReadout({ data }: { data: ReadoutData }) {
  return <Readout data={{ ...data, summary: undefined }} />;
}

export function InspectorReportBar({
  shown,
  headline,
  reportName,
  next,
}: {
  shown: ReadoutData;
  headline: string;
  reportName: string;
  next?: readonly NextTool[];
}) {
  const reportText = useMemo(() => readoutText(shown), [shown]);
  if (!reportText) return null;
  return (
    <LazyResultBar
      status="done"
      label={s.resultBar}
      headline={headline}
      text={{ value: reportText, filename: reportName, copyLabel: s.copyReport }}
      next={next}
      fallback={
        <StandingResult headline={headline} name={reportName}>
          <DownloadButton
            filename={reportName}
            content={reportText}
            label={s.save}
            variant="primary"
            size="lg"
          />
          <CopyButton text={reportText} label={s.copy} what={s.copyReport} size="lg" />
        </StandingResult>
      }
    />
  );
}
