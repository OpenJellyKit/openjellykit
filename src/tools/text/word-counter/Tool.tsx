'use client';

import { InspectorShell } from '@/shells';
import { wordCounterReadout } from './logic';
import { s } from './strings';
import { fields } from './options';

const SAMPLE = s.aWorkbenchEarnsIts;

export default function WordCounter() {
  return (
    <InspectorShell
      fields={fields}
      input={{
        label: s.text,
        placeholder: s.typeOrPasteYourText,
        sample: SAMPLE,
        prose: true,
        rows: 14,
      }}
      resultTitle={s.counts}
      emptyHint={s.startTypingToSee}
      delayMs={80}
      inspect={({ text }, options) => wordCounterReadout(text, options)}
    />
  );
}
