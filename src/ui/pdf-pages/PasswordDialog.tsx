'use client';

import { LockKeyhole } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../Button';
import { TextInput } from '../controls';
import { Spinner } from '../primitives';
import type { IntakeItem } from './desk';
import { s } from '@/strings/ui/pdf-pages';

/**
 * Asks for the password of one protected file, so its pages can be looked at.
 * The password goes to the PDF reader and nowhere else: it is not kept in
 * state after the attempt, not stored, and the file still cannot be saved
 * from, which the dialog says before anyone types.
 */
export function PasswordDialog({
  item,
  onSubmit,
  onSkip,
}: {
  item: IntakeItem;
  onSubmit: (password: string) => void;
  onSkip: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const [password, setPassword] = useState('');
  const trying = item.status === 'opening';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  // After a wrong password the field is ready for the next try.
  useEffect(() => {
    if (item.status === 'locked') inputRef.current?.focus();
  }, [item.status, item.wrongPassword]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        event.preventDefault();
        onSkip();
      }}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 shadow-pop backdrop:animate-fade open:animate-pop-in"
    >
      <form
        method="dialog"
        className="flex flex-col gap-4 p-5"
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
            <h2 id={titleId} className="text-base font-semibold break-words text-ink">
              {s.passwordTitle(item.name)}
            </h2>
            <p id={bodyId} className="mt-1 text-sm text-ink-soft">
              {s.passwordBody}
            </p>
          </div>
        </div>
        <TextInput
          ref={inputRef}
          type="password"
          label={s.passwordLabel}
          value={password}
          onChange={setPassword}
          error={item.wrongPassword && !trying ? s.passwordWrong : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          disabled={trying}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onSkip} className="pointer-coarse:h-11">
            {s.passwordSkip}
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={trying || password === ''}
            className="pointer-coarse:h-11"
          >
            {trying ? <Spinner /> : null}
            <span>{trying ? s.passwordOpening : s.passwordOpen}</span>
          </Button>
        </div>
      </form>
    </dialog>
  );
}
