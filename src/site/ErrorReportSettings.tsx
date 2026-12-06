'use client';

import type { ReactNode } from 'react';
import { Toggle } from '@/ui/controls';
import { useStore } from '@/ui/store-hooks';
import { errorReportsStore } from './error-reports-store';
import { s } from '@/strings/site/settings';

type RowComponent = (props: {
  title: string;
  description: string;
  children: ReactNode;
}) => ReactNode;

/**
 * The switch for error reports, beside the one for page-view counting and
 * built the same way. SettingsPanel renders it only in builds that report
 * errors, so no other build carries it. Off takes effect at once: the boot
 * script reads the choice each time an error happens.
 */
export function ErrorReportSettings({ Row }: { Row: RowComponent }) {
  const choice = useStore(errorReportsStore);
  return (
    <section aria-labelledby="error-reports-heading">
      <h2 id="error-reports-heading" className="label-caps mb-2">
        {s.errorReports}
      </h2>
      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        <Row title={s.sendErrorReports} description={s.whenSomethingBreaks}>
          <Toggle
            label={s.sendErrorReports}
            checked={choice === 'send'}
            onChange={(send) => errorReportsStore.set(send ? 'send' : 'off')}
          />
        </Row>
      </div>
    </section>
  );
}
