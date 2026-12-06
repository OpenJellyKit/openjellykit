'use client';

import { Eraser, FileText, Plus, Printer, Save, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MAX_LINES,
  emptyDraft,
  emptyLine,
  parseDraft,
  profileOf,
  serializeDraft,
  type DocumentDraft,
  type LineDraft,
} from '@/engines/business-docs';
import { downloadText } from '@/lib/download';
import {
  Button,
  Card,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  LazyResultBar,
  StandingResult,
  Notice,
  Pane,
  TextArea,
  TextInput,
  ToolLayout,
  toast,
  useFieldValues,
} from '@/ui';
import { DocumentSheet } from './DocumentSheet';
import { buildDocument, draftSizeError, isoDate, sampleDraft } from './logic';
import { fields } from './options';
import { PRINT_ROOT, SHEET_CSS } from './sheet-css';
import { s } from './strings';

/*
 * A document editor needs a growing list of item rows beside a live preview,
 * which no shell provides, so it is composed from the UI kit. The document
 * kind lives in a field so the other document routes are presets of this one.
 *
 * Output goes through the browser's own print dialog: the preview is rendered
 * a second time straight under <body>, and the print stylesheet hides
 * everything else. That prints every script and language the browser can
 * show, which a PDF library with one embedded font could not.
 */

type TextKey = Exclude<keyof DocumentDraft, 'lines'>;

let nextKey = 0;
const newKey = () => (nextKey += 1);

export default function InvoiceGenerator() {
  const { values, set, patch } = useFieldValues(fields);
  const [draft, setDraft] = useState<DocumentDraft>(emptyDraft);
  const [keys, setKeys] = useState<number[]>(() => draft.lines.map(newKey));
  const [fileError, setFileError] = useState<unknown>(null);

  const kind = values.kind;
  const profile = profileOf(kind);

  const outcome = useMemo(() => {
    try {
      return {
        ok: true as const,
        view: buildDocument({ kind, taxMode: values.taxMode, currency: values.currency, draft }),
      };
    } catch (error) {
      return { ok: false as const, error };
    }
  }, [kind, values.taxMode, values.currency, draft]);

  const view = outcome.ok ? outcome.view : null;
  const hasContent = Boolean(view && (view.rows.length > 0 || view.parties.length > 0));

  function replaceDraft(next: DocumentDraft) {
    setDraft(next);
    setKeys(next.lines.map(newKey));
  }
  function setText(key: TextKey, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  function setLine(index: number, key: keyof LineDraft, value: string) {
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line, i) => (i === index ? { ...line, [key]: value } : line)),
    }));
  }
  function addLine() {
    setDraft((current) => ({ ...current, lines: [...current.lines, emptyLine()] }));
    setKeys((current) => [...current, newKey()]);
  }
  function removeLine(index: number) {
    setDraft((current) => ({
      ...current,
      lines:
        current.lines.length === 1 ? [emptyLine()] : current.lines.filter((_, i) => i !== index),
    }));
    setKeys((current) =>
      current.length === 1 ? [newKey()] : current.filter((_, i) => i !== index),
    );
  }

  async function openDraft(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = draftSizeError(file.size);
    if (refusal) {
      setFileError(refusal);
      return;
    }
    try {
      const saved = parseDraft(await file.text());
      patch({ kind: saved.kind, taxMode: saved.taxMode, currency: saved.currency });
      replaceDraft(saved.draft);
      setFileError(null);
      toast(s.draftOpened);
    } catch (error) {
      setFileError(error);
    }
  }

  function saveDraft() {
    downloadText(
      serializeDraft({ kind, taxMode: values.taxMode, currency: values.currency, draft }),
      s.draftFilename(kind),
      'application/json',
    );
  }

  const text = (key: TextKey, label: string, extra: { placeholder?: string } = {}) => (
    <TextInput
      label={label}
      value={draft[key]}
      onChange={(value) => setText(key, value)}
      {...extra}
    />
  );
  const area = (key: TextKey, label: string) => (
    <TextArea
      label={label}
      value={draft[key]}
      onChange={(value) => setText(key, value)}
      className="h-24"
    />
  );

  return (
    <ToolLayout>
      <style>{SHEET_CSS}</style>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => replaceDraft(sampleDraft(isoDate(new Date())))}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            onClick={() => {
              replaceDraft(emptyDraft());
              setFileError(null);
            }}
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <Pane title={s.details}>
            <div className="grid gap-3 sm:grid-cols-2">
              {text('number', s.numberLabel(kind))}
              {text('issueDate', s.issueDateLabel(kind), { placeholder: s.datePlaceholder })}
              {profile.secondDate
                ? text('secondDate', s.secondDateLabel(profile.secondDate), {
                    placeholder: s.datePlaceholder,
                  })
                : null}
              {profile.reference
                ? text('reference', s.referenceLabel(profile.reference, kind))
                : null}
              {profile.paymentMethod ? text('paymentMethod', s.paymentMethod) : null}
              {profile.paymentTerms ? text('paymentTerms', s.paymentTerms) : null}
              {profile.incoterms ? text('incoterms', s.incoterms) : null}
              {profile.shippingMethod ? text('shippingMethod', s.shippingMethod) : null}
            </div>
          </Pane>

          <Pane title={s.parties}>
            <div className="grid gap-3 sm:grid-cols-2">
              {area('from', s.fromLabel(kind))}
              {area('to', s.toLabel(kind))}
              {profile.shipTo ? area('shipTo', s.shipToLabel(kind)) : null}
            </div>
          </Pane>

          <Pane
            title={s.items}
            footer={draft.lines.length >= MAX_LINES ? s.linesFull(MAX_LINES) : s.numberHint}
          >
            <div className="flex flex-col gap-3">
              {draft.lines.map((line, index) => (
                <fieldset key={keys[index] ?? index} className="rounded-md border border-line p-3">
                  <legend className="px-1 text-xs font-medium text-ink-soft">
                    {s.lineLegend(index + 1)}
                  </legend>
                  <div className="flex items-end gap-2">
                    <TextInput
                      label={s.description}
                      value={line.description}
                      onChange={(value) => setLine(index, 'description', value)}
                      className="min-w-0 flex-1"
                    />
                    <IconButton
                      label={s.removeLine(index + 1)}
                      icon={<Trash2 aria-hidden="true" />}
                      onClick={() => removeLine(index)}
                    />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {profile.sku ? (
                      <TextInput
                        label={s.sku}
                        value={line.sku}
                        onChange={(value) => setLine(index, 'sku', value)}
                      />
                    ) : null}
                    <TextInput
                      label={s.quantity}
                      value={line.quantity}
                      inputMode="decimal"
                      onChange={(value) => setLine(index, 'quantity', value)}
                    />
                    {profile.priced ? (
                      <>
                        <TextInput
                          label={s.unitPrice}
                          value={line.unitPrice}
                          inputMode="decimal"
                          onChange={(value) => setLine(index, 'unitPrice', value)}
                        />
                        <TextInput
                          label={s.discountPercent}
                          value={line.discountPercent}
                          inputMode="decimal"
                          suffix={s.percentSuffix}
                          onChange={(value) => setLine(index, 'discountPercent', value)}
                        />
                        {values.taxMode !== 'none' ? (
                          <TextInput
                            label={s.taxPercent}
                            value={line.taxPercent}
                            inputMode="decimal"
                            suffix={s.percentSuffix}
                            onChange={(value) => setLine(index, 'taxPercent', value)}
                          />
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </fieldset>
              ))}
              <div>
                <Button
                  icon={<Plus aria-hidden="true" />}
                  onClick={addLine}
                  disabled={draft.lines.length >= MAX_LINES}
                >
                  {s.addLine}
                </Button>
              </div>
            </div>
          </Pane>

          <Pane title={s.more}>
            <div className="flex flex-col gap-3">
              {profile.reason ? area('reason', s.reason) : null}
              {profile.priced && profile.partPayment ? text('amountPaid', s.amountPaidField) : null}
              {area('notes', s.notes)}
            </div>
          </Pane>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane title={s.preview} bodyClassName="flex flex-col gap-3">
            {!outcome.ok ? <ErrorNotice error={outcome.error} /> : null}
            {view && view.warnings.length > 0 ? (
              <Notice tone="warn">{view.warnings.join(' ')}</Notice>
            ) : null}
            {view && hasContent ? (
              <div className="rounded-md border border-line">
                <DocumentSheet view={view} />
              </div>
            ) : outcome.ok ? (
              <EmptyState icon={<FileText aria-hidden="true" />} title={s.nothingYet}>
                {s.nothingYetHint}
              </EmptyState>
            ) : null}
          </Pane>

          {view && hasContent ? (
            <LazyResultBar
              status="done"
              label={s.resultBar}
              headline={s.readyToPrint(view.title)}
              onPrint={() => window.print()}
              printLabel={s.print}
              // The same button, plain, until the bar's code is fetched.
              fallback={
                <StandingResult headline={s.readyToPrint(view.title)}>
                  <Button
                    variant="primary"
                    size="lg"
                    icon={<Printer aria-hidden="true" />}
                    onClick={() => window.print()}
                  >
                    {s.print}
                  </Button>
                </StandingResult>
              }
            />
          ) : null}

          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {view && hasContent ? null : (
                <Button variant="primary" icon={<Printer aria-hidden="true" />} disabled>
                  {s.print}
                </Button>
              )}
              <Button icon={<Save aria-hidden="true" />} onClick={saveDraft}>
                {s.saveDraft}
              </Button>
            </div>
            <p className="text-sm text-ink-soft">{s.printHint}</p>
            <Dropzone
              compact
              multiple={false}
              paste={false}
              accept={['.json', 'application/json']}
              title={s.openDraft}
              hint={s.draftHint}
              onFiles={(files) => void openDraft(files)}
            />
            {fileError ? <ErrorNotice error={fileError} /> : null}
          </Card>
        </div>
      </div>

      {view && hasContent
        ? createPortal(
            <div className={PRINT_ROOT}>
              <DocumentSheet view={view} />
            </div>,
            document.body,
          )
        : null}
    </ToolLayout>
  );
}
