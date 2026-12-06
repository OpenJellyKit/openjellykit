'use client';

import { readBytes } from '@/lib/files';
import { InspectorShell } from '@/shells';
import { decodeTextFile, inspect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function WhitespaceVisualizer() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      layout="stack"
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: s.sample, rows: 8 }}
      file={{ title: s.fileTitle }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options) =>
        inspect(file ? decodeTextFile(await readBytes(file)) : text, options)
      }
    />
  );
}
