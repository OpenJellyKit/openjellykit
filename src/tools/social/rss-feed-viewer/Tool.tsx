'use client';

import { InspectorShell } from '@/shells';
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
      inspect={async ({ text, file }, options) => {
        const [{ decodeFeedBytes, inspect }, filesLib] = await Promise.all([
          import('./logic'),
          file ? import('@/lib/files') : Promise.resolve(null),
        ]);
        return inspect(
          file && filesLib ? decodeFeedBytes(await filesLib.readBytes(file)) : text,
          options,
        );
      }}
    />
  );
}
