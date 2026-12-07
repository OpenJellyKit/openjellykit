'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { byteLength } from '@/lib/text';
import {
  Button,
  CopyButton,
  ErrorNotice,
  Notice,
  Pane,
  TextArea,
  TextInput,
  Toggle,
  ToolLayout,
  useFieldValues,
  useInputLimits,
} from '@/ui';
import {
  buildLink,
  LONG_LINK,
  MAX_NOTE_BYTES,
  openNote,
  parseFragment,
  sealNote,
  type ParsedLink,
} from './logic';
import { fields } from './options';
import { s } from './strings';

function readHash(hash: string): { link: ParsedLink | null; error: unknown } {
  try {
    return { link: parseFragment(hash), error: null };
  } catch (error) {
    return { link: null, error };
  }
}

export default function EncryptedShareLink() {
  // Tools render on the client only, so the address is available from the start.
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const opened = useMemo(() => readHash(hash), [hash]);

  function writeNew() {
    // Drop the note from the address bar without adding a history entry.
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setHash('');
  }

  if (opened.link || opened.error) {
    return <Reader key={hash} link={opened.link} linkError={opened.error} onWriteNew={writeNew} />;
  }
  return <Writer />;
}

function Writer() {
  const { values, set } = useFieldValues(fields);
  const { checkText } = useInputLimits();
  const [note, setNote] = useState('');
  const [password, setPassword] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);

  useEffect(
    () => () => {
      generation.current += 1;
    },
    [],
  );

  function changeNote(next: string) {
    generation.current += 1;
    setBusy(false);
    const refusal = checkText(next);
    setError(refusal);
    if (refusal) return;
    setNote(next);
    setLink('');
  }

  async function create() {
    const ticket = ++generation.current;
    setBusy(true);
    setError(null);
    setLink('');
    try {
      const fragment = await sealNote(note, values.protect ? password : null);
      if (generation.current !== ticket) return;
      setLink(buildLink(window.location.href, fragment));
    } catch (caught) {
      if (generation.current === ticket) setError(caught);
    } finally {
      if (generation.current === ticket) setBusy(false);
    }
  }

  return (
    <ToolLayout>
      <Pane
        title={s.writeTitle}
        actions={
          <Button size="sm" variant="ghost" onClick={() => changeNote(s.sample)}>
            {s.loadSample}
          </Button>
        }
        footer={s.bytesUsed(byteLength(note), MAX_NOTE_BYTES)}
      >
        <div className="flex flex-col gap-4">
          <TextArea
            label={s.noteLabel}
            value={note}
            onChange={changeNote}
            placeholder={s.notePlaceholder}
            rows={6}
          />
          <Toggle
            label={s.requirePassword}
            hint={s.requirePasswordHelp}
            checked={values.protect}
            onChange={(checked) => {
              generation.current += 1;
              setBusy(false);
              set('protect', checked);
              setLink('');
            }}
          />
          {values.protect ? (
            <TextInput
              label={s.password}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(next) => {
                generation.current += 1;
                setBusy(false);
                setPassword(next);
                setLink('');
              }}
            />
          ) : null}
          <div>
            <Button variant="primary" onClick={() => void create()} disabled={busy}>
              {busy ? s.creating : s.create}
            </Button>
          </div>
          {error ? <ErrorNotice error={error} /> : null}
        </div>
      </Pane>
      {link ? (
        <Pane
          title={s.linkTitle}
          actions={<CopyButton text={link} label={s.copyLink} what={s.linkWhat} size="sm" />}
          footer={s.linkLength(link.length)}
        >
          <div className="flex flex-col gap-3">
            <TextArea label={s.linkLabel} value={link} readOnly mono rows={4} />
            <Notice role="status" tone="info">
              {s.linkHint}
            </Notice>
            {link.length > LONG_LINK ? <Notice tone="warn">{s.longLink}</Notice> : null}
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}

function Reader({
  link,
  linkError,
  onWriteNew,
}: {
  link: ParsedLink | null;
  linkError: unknown;
  onWriteNew: () => void;
}) {
  const [password, setPassword] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(linkError);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);

  useEffect(
    () => () => {
      generation.current += 1;
    },
    [],
  );

  async function show() {
    if (!link) return;
    const ticket = ++generation.current;
    setBusy(true);
    setError(null);
    try {
      const opened = await openNote(link, link.needsPassword ? password : null);
      if (generation.current !== ticket) return;
      setNote(opened);
    } catch (caught) {
      if (generation.current === ticket) setError(caught);
    } finally {
      if (generation.current === ticket) setBusy(false);
    }
  }

  const writeNew = (
    <Button variant="secondary" onClick={onWriteNew}>
      {s.writeNew}
    </Button>
  );

  return (
    <ToolLayout>
      <Pane title={s.readTitle}>
        <div className="flex flex-col gap-4">
          {link && note === null ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void show();
              }}
            >
              <p className="text-sm text-ink-soft">
                {link.needsPassword ? s.readPasswordIntro : s.readIntro}
              </p>
              {link.needsPassword ? (
                <TextInput
                  label={s.password}
                  type="password"
                  autoComplete="off"
                  value={password}
                  onChange={(next) => {
                    generation.current += 1;
                    setBusy(false);
                    setPassword(next);
                  }}
                />
              ) : null}
              <div>
                <Button variant="primary" type="submit" disabled={busy}>
                  {busy ? s.opening : s.show}
                </Button>
              </div>
            </form>
          ) : null}
          {note !== null ? (
            <>
              <Notice role="status" tone="ok">
                {s.noteShown}
              </Notice>
              <TextArea label={s.decrypted} value={note} readOnly rows={8} />
              <div className="flex flex-wrap gap-2">
                <CopyButton text={note} label={s.copyNote} what={s.noteWhat} />
                {writeNew}
              </div>
            </>
          ) : null}
          {error ? <ErrorNotice error={error} /> : null}
          {note === null ? <div>{writeNew}</div> : null}
        </div>
      </Pane>
    </ToolLayout>
  );
}
