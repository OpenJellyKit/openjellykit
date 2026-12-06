'use client';

import { InspectorShell } from '@/shells';
import { checkPassword, knownWords, strengthReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

let loaded = false;

export default function PasswordStrengthChecker() {
  return (
    <InspectorShell
      fields={fields}
      source="text"
      optionsPlacement="side"
      input={{
        label: s.password,
        placeholder: s.passwordPlaceholder,
        sample: s.sample,
        rows: 2,
      }}
      resultTitle={s.result}
      emptyHint={s.emptyHint}
      inspect={async ({ text }, options, { signal, progress }) => {
        if (!loaded) progress(null, s.loading);
        const strength = await checkPassword(text, knownWords(options.known));
        loaded = true;
        signal.throwIfAborted();
        return strengthReadout(strength);
      }}
    />
  );
}
