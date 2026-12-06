'use client';

import { Eraser, Printer, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Button,
  Card,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
} from '@/ui';
import { CalendarView } from './CalendarView';
import { buildCalendar, parseEvents } from './logic';
import { fields, type Options } from './options';
import { PRINT_ROOT, sheetCss } from './sheet-css';
import { s } from './strings';

/*
 * A printable page needs a live preview beside its options and a second copy
 * placed straight under <body> for the print stylesheet, which no shell
 * provides, so this is composed from the UI kit. Events are kept out of the
 * address on purpose: they can be personal, and the options alone make a link.
 */

/** Opens on the current month; the field coerces the value, so the cast cannot produce a bad one. */
function startingMonth(): Partial<Options> {
  const now = new Date();
  return { year: now.getFullYear(), month: String(now.getMonth() + 1) as Options['month'] };
}

export default function PrintableCalendar() {
  const [initialValues] = useState(startingMonth);
  const { values, set } = useFieldValues(fields, { persist: 'hash', initialValues });
  const { checkText } = useInputLimits();
  const [eventsText, setEventsText] = useState('');
  const [refusal, setRefusal] = useState<unknown>(null);

  const outcome = useMemo(() => {
    try {
      return { ok: true as const, sheet: buildCalendar(values, parseEvents(eventsText)) };
    } catch (error) {
      return { ok: false as const, error };
    }
  }, [values, eventsText]);

  function takeEvents(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setEventsText(next);
  }

  const sheet = outcome.ok ? outcome.sheet : null;

  return (
    <ToolLayout>
      <style>{sheetCss(values.orientation)}</style>
      <Card className="py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Pane title={s.preview}>
          {sheet ? (
            // Focusable so that a keyboard can scroll the sheet sideways on a narrow screen.
            <div
              tabIndex={0}
              className="scrollbar-slim overflow-x-auto rounded-md border border-line"
            >
              <CalendarView sheet={sheet} options={values} />
            </div>
          ) : (
            <ErrorNotice error={outcome.ok ? null : outcome.error} />
          )}
        </Pane>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <Button
              variant="primary"
              icon={<Printer aria-hidden="true" />}
              disabled={!sheet}
              onClick={() => window.print()}
            >
              {s.print}
            </Button>
            <p className="text-sm text-ink-soft">{s.printHint}</p>
          </Card>

          <Pane
            title={s.events}
            actions={
              <>
                <IconButton
                  label={s.loadSample}
                  icon={<Sparkles aria-hidden="true" />}
                  onClick={() => takeEvents(s.sampleEvents)}
                />
                <IconButton
                  label={s.clearEvents}
                  icon={<Eraser aria-hidden="true" />}
                  onClick={() => takeEvents('')}
                />
              </>
            }
          >
            <TextArea
              label={s.eventsLabel}
              value={eventsText}
              onChange={takeEvents}
              hint={s.eventsHint}
              placeholder={s.eventsPlaceholder}
              rows={8}
            />
            {refusal ? <ErrorNotice error={refusal} /> : null}
            {sheet && eventsText.trim() ? (
              <Notice tone="info" role="status" className="mt-3">
                {s.shownEvents(sheet.listed.length, sheet.outside)}
              </Notice>
            ) : null}
          </Pane>
        </div>
      </div>

      {sheet
        ? createPortal(
            <div className={PRINT_ROOT}>
              <CalendarView sheet={sheet} options={values} />
            </div>,
            document.body,
          )
        : null}
    </ToolLayout>
  );
}
