'use client';

import { readBytes } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { decodeFeedBytes, inspect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RssFeedViewer() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{
        label: s.inputLabel,
        placeholder: s.inputPlaceholder,
        sample: s.sample,
        rows: 12,
      }}
      file={{ title: s.dropFile }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options) =>
        inspect(file ? decodeFeedBytes(await readBytes(file)) : text, options)
      }
    />
  );
}
