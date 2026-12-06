'use client';

import { CalculatorShell } from '@/shells';
import { DownloadButton } from '@/ui';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SchemaMarkupGenerator() {
  return (
    <CalculatorShell
      fields={fields}
      compute={calculate}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      resultExtra={(values, readout) => {
        const markup = readout.sections.find((section) => section.kind === 'code');
        if (markup?.kind !== 'code') return null;
        return values.wrap ? (
          <DownloadButton
            filename="structured-data.html"
            content={markup.text}
            type="text/html"
            label={s.download}
          />
        ) : (
          <DownloadButton
            filename="structured-data.jsonld"
            content={markup.text}
            type="application/ld+json"
            label={s.download}
          />
        );
      }}
    />
  );
}
