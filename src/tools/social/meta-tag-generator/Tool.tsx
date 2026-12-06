'use client';

import { CalculatorShell } from '@/shells';
import { DownloadButton } from '@/ui';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function MetaTagGenerator() {
  return (
    <CalculatorShell
      fields={fields}
      compute={calculate}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      resultExtra={(_values, readout) => {
        const html = readout.sections.find((section) => section.kind === 'code');
        return html?.kind === 'code' ? (
          <DownloadButton
            filename="meta-tags.html"
            content={html.text}
            type="text/html"
            label={s.download}
          />
        ) : null;
      }}
    />
  );
}
