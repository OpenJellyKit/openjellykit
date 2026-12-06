'use client';

import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { toStyleObject } from '@/engines/css-effects';
import {
  Button,
  CopyButton,
  FieldsForm,
  IconButton,
  Pane,
  Select,
  Slider,
  TextInput,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  buildCss,
  buildHtml,
  checkBasis,
  containerProperties,
  itemAt,
  itemProperties,
  withItem,
  withoutItem,
  type AlignSelf,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const ALIGN_OPTIONS: { value: AlignSelf; label: string }[] = [
  { value: 'auto', label: s.autoSelf },
  { value: 'flex-start', label: s.start },
  { value: 'flex-end', label: s.end },
  { value: 'center', label: s.center },
  { value: 'baseline', label: s.baseline },
  { value: 'stretch', label: s.stretch },
];

const DIRECTION_NAMES: Record<string, string> = {
  row: s.row,
  'row-reverse': s.rowReverse,
  column: s.column,
  'column-reverse': s.columnReverse,
};

/** Demo sizes, so that alignment along both axes is visible in the preview. */
const EXTENT = [56, 80, 64, 96, 72];

function CodePane({ title, text }: { title: string; text: string }) {
  return (
    <Pane title={title} flush actions={<CopyButton text={text} label={s.copy} variant="ghost" />}>
      <pre
        tabIndex={0}
        className="max-h-80 scrollbar-slim overflow-auto p-3 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink"
      >
        {text}
      </pre>
    </Pane>
  );
}

export default function FlexboxPlayground() {
  const { values, set, patch, reset, pristine } = useFieldValues(fields, { persist: 'hash' });
  const [chosen, setChosen] = useState(1);
  const [basisDraft, setBasisDraft] = useState<{ index: number; text: string } | null>(null);

  const selected = Math.min(chosen, values.count);
  const item = itemAt(values.items, selected);
  const draft = basisDraft?.index === selected ? basisDraft.text : item.basis;
  let basisInvalid = false;
  try {
    checkBasis(draft);
  } catch {
    basisInvalid = true;
  }

  const vertical = values.direction.startsWith('column');
  const itemOptions = Array.from({ length: values.count }, (_, index) => ({
    value: String(index + 1),
    label: s.itemOption(index + 1),
  }));

  function change(next: Partial<typeof item>) {
    set('items', withItem(values.items, selected, next));
  }

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4 max-lg:order-2">
        <Pane
          title={s.containerTitle}
          actions={
            <IconButton
              label={s.reset}
              icon={<RotateCcw aria-hidden="true" />}
              disabled={pristine}
              onClick={() => {
                reset();
                setBasisDraft(null);
              }}
            />
          }
        >
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Pane>

        <Pane title={s.itemTitle}>
          <div className="flex flex-col gap-4">
            <p className="text-sm text-ink-soft">{s.itemHint}</p>
            <Select
              label={s.item}
              value={String(selected)}
              options={itemOptions}
              onChange={(value) => setChosen(Number(value))}
            />
            <Slider
              label={s.grow}
              value={item.grow}
              min={0}
              max={10}
              onChange={(grow) => change({ grow })}
            />
            <Slider
              label={s.shrink}
              value={item.shrink}
              min={0}
              max={10}
              onChange={(shrink) => change({ shrink })}
            />
            <TextInput
              label={s.basis}
              hint={s.basisHint}
              mono
              maxLength={20}
              value={draft}
              error={basisInvalid ? s.badBasis : undefined}
              onChange={(text) => {
                setBasisDraft({ index: selected, text });
                try {
                  change({ basis: checkBasis(text) });
                } catch {
                  // The field shows the problem; the last good value stays in use.
                }
              }}
            />
            <Slider
              label={s.order}
              value={item.order}
              min={-12}
              max={12}
              onChange={(order) => change({ order })}
            />
            <Select
              label={s.alignSelf}
              value={item.alignSelf}
              options={ALIGN_OPTIONS}
              onChange={(alignSelf) => change({ alignSelf })}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  set('items', withoutItem(values.items, selected));
                  setBasisDraft(null);
                }}
              >
                {s.resetItem}
              </Button>
              <Button
                variant="ghost"
                disabled={values.items === ''}
                onClick={() => {
                  patch({ items: '' });
                  setBasisDraft(null);
                }}
              >
                {s.resetAllItems}
              </Button>
            </div>
          </div>
        </Pane>
      </div>

      <div className="flex min-w-0 flex-col gap-4 max-lg:order-1">
        <Pane title={s.previewTitle} footer={<span>{s.sizesNote}</span>}>
          {/* The layout is the tool's output, so the flex properties are inline styles. */}
          <div
            role="group"
            aria-label={s.previewAlt(values.count, DIRECTION_NAMES[values.direction] ?? '')}
            className="w-full overflow-auto rounded-md border border-dashed border-line-strong bg-sunken p-2"
            style={{ height: values.height, ...toStyleObject(containerProperties(values)) }}
          >
            {Array.from({ length: values.count }, (_, index) => {
              const n = index + 1;
              const own = itemAt(values.items, n);
              const extent = EXTENT[index % EXTENT.length] ?? 64;
              const isSelected = n === selected;
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={s.itemButton(n, isSelected)}
                  onClick={() => setChosen(n)}
                  className={
                    isSelected
                      ? 'flex items-center justify-center rounded-md border-2 border-accent-strong bg-accent font-mono text-sm font-semibold text-on-accent'
                      : 'flex items-center justify-center rounded-md border-2 border-transparent bg-accent-soft font-mono text-sm text-accent-text'
                  }
                  style={{
                    minWidth: vertical ? 48 + (index % 3) * 16 : 48,
                    minHeight: vertical ? 36 : extent / 1.6,
                    padding: vertical ? '4px 12px' : `4px ${8 + (index % 3) * 6}px`,
                    ...toStyleObject(itemProperties(own)),
                  }}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </Pane>

        <CodePane title={s.cssTitle} text={buildCss(values)} />
        <CodePane title={s.htmlTitle} text={buildHtml(values.count)} />
      </div>
    </ToolLayout>
  );
}
