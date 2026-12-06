'use client';

import { LockKeyhole } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../Button';
import { TextInput } from '../controls';
import { Spinner } from '../primitives';
import { s } from '@/strings/ui/pdf-stage';

export type PasswordPromptProps = {
  /** The file's name, for the heading. */
  name: string;
  /** What the tool does with a protected file, said before anyone types. */
  note: string;
  /** A password was tried and did not open the file. */
  wrongPassword: boolean;
  /** One is being tried now. */
  trying: boolean;
  onSubmit: (password: string) => void;
};

/**
 * Asks, in the page, for the password of a protected PDF. The password goes
 * to the reader and nowhere else: the field is emptied as it is handed over,
 * and nothing is stored. `note` says what the tool will do with the opened
 * file, so nobody types a password to find out afterwards.
 */
export function PasswordPrompt({
  name,
  note,
  wrongPassword,
  trying,
  onSubmit,
}: PasswordPromptProps) {
  const [password, setPassword] = useState('');
  const input = useRef<HTMLInputElement>(null);

  // After a wrong password the field is ready for the next try.
  useEffect(() => {
    if (wrongPassword && !trying) input.current?.focus();
  }, [wrongPassword, trying]);

  return (
    <form
      data-pdf-password=""
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 shadow-lift"
      onSubmit={(event) => {
        event.preventDefault();
        if (trying || password === '') return;
        onSubmit(password);
        setPassword('');
      }}
    >
      <div className="flex items-start gap-3">
        <LockKeyhole aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-faint" />
        <div className="min-w-0">
          <h3 className="text-base font-semibold break-words text-ink">{s.lockedTitle(name)}</h3>
          <p className="mt-1 text-sm text-ink-soft">{note}</p>
          <p className="mt-1 text-sm text-ink-soft">{s.passwordPrivacy}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <TextInput
          ref={input}
          type="password"
          label={s.passwordLabel}
          value={password}
          onChange={setPassword}
          error={wrongPassword && !trying ? s.passwordWrong : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          disabled={trying}
          className="min-w-0 flex-1 basis-56"
        />
        <Button type="submit" variant="primary" disabled={trying || password === ''}>
          {trying ? <Spinner /> : null}
          <span>{trying ? s.passwordOpening : s.passwordOpen}</span>
        </Button>
      </div>
    </form>
  );
}
