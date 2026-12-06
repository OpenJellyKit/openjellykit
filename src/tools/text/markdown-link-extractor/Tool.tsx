'use client';

import { InspectorShell } from '@/shells';
import { inspectLinks } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function MarkdownLinkExtractor() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, sample: s.sample, rows: 12 }}
      file={{ title: s.fileTitle }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options) =>
        inspectLinks(file ? await file.text() : text, options)
      }
    />
  );
}
