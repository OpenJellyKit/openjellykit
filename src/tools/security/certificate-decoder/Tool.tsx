'use client';

import { InspectorShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

export default function CertificateDecoder() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: s.sample, rows: 10 }}
      file={{ title: s.orOpenAFile, hint: s.fileHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, _options, { signal }) => {
        const [{ decodeCertificates, decodeReadout }, input] = await Promise.all([
          import('./logic'),
          file ? file.arrayBuffer().then((buf) => new Uint8Array(buf)) : Promise.resolve(text),
        ]);
        signal.throwIfAborted();
        return decodeReadout(await decodeCertificates(input, Date.now()));
      }}
    />
  );
}
