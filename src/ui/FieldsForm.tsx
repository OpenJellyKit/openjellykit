'use client';

import { cx } from '@/lib/cx';
import { isVisible, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import {
  ColorInput,
  NumberInput,
  Segmented,
  Select,
  Slider,
  TextArea,
  TextInput,
  Toggle,
} from './controls';

export type FieldsFormProps<F extends Fields> = {
  fields: F;
  values: FieldValues<F>;
  onChange: <K extends keyof F>(key: K, value: FieldValues<F>[K]) => void;
  /**
   * `row` flows controls left to right and wraps (option bars above a pane);
   * `stack` puts one per line (side panels); `grid` uses two columns from
   * tablet width (calculator forms).
   */
  layout?: 'row' | 'stack' | 'grid';
  className?: string;
};

/** Renders the controls for a set of declarative fields. */
export function FieldsForm<F extends Fields>({
  fields,
  values,
  onChange,
  layout = 'stack',
  className,
}: FieldsFormProps<F>) {
  const record = values as Record<string, FieldValue>;
  const change = onChange as (key: string, value: FieldValue) => void;
  const visible = Object.entries(fields).filter(([, definition]) => isVisible(definition, record));
  if (visible.length === 0) return null;

  return (
    <div
      className={cx(
        layout === 'row' && 'flex flex-wrap items-end gap-x-5 gap-y-3',
        layout === 'stack' && 'flex flex-col gap-4',
        layout === 'grid' && 'grid gap-4 sm:grid-cols-2',
        className,
      )}
    >
      {visible.map(([key, definition]) => {
        const value = record[key];
        const width = layout === 'row' ? 'w-full sm:w-auto sm:min-w-36' : undefined;
        switch (definition.kind) {
          case 'toggle':
            return (
              <Toggle
                key={key}
                label={definition.label}
                hint={definition.help}
                checked={Boolean(value)}
                onChange={(next) => change(key, next)}
              />
            );
          case 'select':
            return definition.display === 'segmented' ? (
              <Segmented
                key={key}
                label={definition.label}
                hint={definition.help}
                value={String(value)}
                options={definition.options}
                onChange={(next) => change(key, next)}
              />
            ) : (
              <Select
                key={key}
                label={definition.label}
                hint={definition.help}
                value={String(value)}
                options={definition.options}
                onChange={(next) => change(key, next)}
                className={width}
              />
            );
          case 'number':
            return definition.display === 'slider' ? (
              <Slider
                key={key}
                label={definition.label}
                hint={definition.help}
                value={Number(value)}
                min={definition.min ?? 0}
                max={definition.max ?? 100}
                step={definition.step}
                unit={definition.unit}
                onChange={(next) => change(key, next)}
                className={layout === 'row' ? 'w-full sm:w-48' : undefined}
              />
            ) : (
              <NumberInput
                key={key}
                label={definition.label}
                hint={definition.help}
                value={Number(value)}
                min={definition.min}
                max={definition.max}
                step={definition.step}
                unit={definition.unit}
                onChange={(next) => change(key, next)}
                className={layout === 'row' ? 'w-full sm:w-36' : undefined}
              />
            );
          case 'color':
            return (
              <ColorInput
                key={key}
                label={definition.label}
                hint={definition.help}
                value={String(value)}
                onChange={(next) => change(key, next)}
                className={layout === 'row' ? 'w-full sm:w-44' : undefined}
              />
            );
          case 'text':
            return definition.multiline ? (
              <TextArea
                key={key}
                label={definition.label}
                hint={definition.help}
                value={String(value)}
                mono={definition.mono ?? false}
                rows={4}
                placeholder={definition.placeholder}
                maxLength={definition.maxLength}
                onChange={(next) => change(key, next)}
                className={cx(layout === 'grid' && 'sm:col-span-2', layout === 'row' && 'w-full')}
              />
            ) : (
              <TextInput
                key={key}
                label={definition.label}
                hint={definition.help}
                value={String(value)}
                mono={definition.mono}
                placeholder={definition.placeholder}
                maxLength={definition.maxLength}
                inputMode={definition.inputMode}
                onChange={(next) => change(key, next)}
                className={
                  layout === 'row'
                    ? definition.mono
                      ? 'w-full sm:w-auto sm:max-w-2xl sm:min-w-72 sm:flex-1'
                      : 'w-full sm:w-56'
                    : undefined
                }
              />
            );
        }
      })}
    </div>
  );
}
