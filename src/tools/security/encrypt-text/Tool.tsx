'use client';

import { useEffect } from 'react';
import { createKeyCache } from '@/engines/password-encryption';
import { TextTransformShell } from '@/shells';
import { transform } from './logic';
import { fields } from './options';
import { s } from './strings';

// Deriving a key takes a noticeable moment, so editing the message does not repeat it.
const keys = createKeyCache();

export default function EncryptText() {
  useEffect(() => () => keys.clear(), []);

  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.message, placeholder: s.messagePlaceholder }}
      output={{
        label: s.result,
        filename: (options) =>
          options.direction === 'encrypt' ? 'encrypted.txt' : 'decrypted.txt',
        mime: 'text/plain',
      }}
      swap={(options) => ({ direction: options.direction === 'encrypt' ? 'decrypt' : 'encrypt' })}
      delayMs={300}
      transform={(input, options, signal) => transform(input, options, { keys, signal })}
    />
  );
}
