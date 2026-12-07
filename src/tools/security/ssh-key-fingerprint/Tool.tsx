'use client';

import { InspectorShell } from '@/shells';
import { s } from './strings';

export default function SshKeyFingerprint() {
  return (
    <InspectorShell
      source="both"
      input={{ label: s.publicKey, placeholder: s.placeholder, sample: s.sample, rows: 5 }}
      file={{ title: s.orOpenAFile, hint: s.fileHint }}
      resultTitle={s.result}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, _options, { signal }) => {
        const [source, { fingerprintReadout, parseKeys }] = await Promise.all([
          file ? file.text() : Promise.resolve(text),
          import('./logic'),
        ]);
        signal.throwIfAborted();
        return fingerprintReadout(parseKeys(source));
      }}
    />
  );
}
