'use client';

import { Check } from 'lucide-react';
import { cx } from '@/lib/cx';
import type { FieldState } from '@/ui';
import { buttonClass, ColorInput, Pane, Segmented, Select, Slider, Toggle } from '@/ui';
import { backdropCss, PRESETS, type PresetId } from './logic';
import type { fields as allFields } from './options';
import { s } from './strings';

type State = FieldState<typeof allFields>;

export type ControlsProps = {
  fields: typeof allFields;
  values: State['values'];
  set: State['set'];
  /** The size of the saved picture, in words. */
  dimensions: string;
  /** Whether the chosen format has a quality to set. */
  lossy: boolean;
};

/** Everything beside the stage: the backdrop, the frame and what is saved. */
export function Controls({ fields, values, set, dimensions, lossy }: ControlsProps) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Pane title={s.backgroundTitle}>
        <div className="flex flex-col gap-4">
          <Segmented
            label={s.background}
            hideLabel
            value={values.background}
            options={fields.background.options}
            onChange={(value) => set('background', value)}
          />
          {values.background === 'preset' ? (
            <div role="group" aria-label={s.preset} className="grid grid-cols-4 gap-2">
              {fields.preset.options.map((option) => {
                const active = option.value === values.preset;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-label={option.label}
                    title={option.label}
                    aria-pressed={active}
                    data-studio-preset={option.value}
                    onClick={() => set('preset', option.value)}
                    className={cx(
                      'flex h-11 press-small items-center justify-center rounded-md border border-field shadow-lift',
                      active && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
                    )}
                    style={{ background: backdropCss(PRESETS[option.value as PresetId]) }}
                  >
                    {/* The chosen one carries a tick on a plate of its own, legible on any swatch. */}
                    {active ? (
                      <span className="flex size-5 items-center justify-center rounded-full bg-surface text-ink shadow-lift">
                        <Check aria-hidden="true" className="size-3.5" />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
          {values.background === 'solid' ? (
            <ColorInput
              label={s.solid}
              value={values.solid}
              onChange={(value) => set('solid', value)}
            />
          ) : null}
          {values.background === 'custom' ? (
            <>
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                <ColorInput
                  label={s.from}
                  value={values.from}
                  onChange={(value) => set('from', value)}
                />
                <ColorInput label={s.to} value={values.to} onChange={(value) => set('to', value)} />
              </div>
              <Slider
                label={s.angle}
                value={values.angle}
                min={0}
                max={360}
                step={5}
                unit={s.degrees}
                onChange={(value) => set('angle', value)}
              />
            </>
          ) : null}
          {values.background === 'none' ? (
            <p className="text-xs text-ink-faint">{s.noneNote}</p>
          ) : null}
        </div>
      </Pane>

      <Pane title={s.frameTitle}>
        <div className="flex flex-col gap-4">
          <div role="group" aria-label={s.aspect} className="flex flex-col gap-1.5">
            <span aria-hidden="true" className="text-[13px] font-medium text-ink">
              {s.aspect}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {fields.aspect.options.map((option) => {
                const active = option.value === values.aspect;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => set('aspect', option.value)}
                    className={buttonClass(
                      'secondary',
                      'sm',
                      cx(
                        'font-mono tabular',
                        active && 'border-accent-line! bg-accent-soft! text-accent-text!',
                      ),
                    )}
                  >
                    {active ? <Check aria-hidden="true" className="-ml-0.5 size-3.5" /> : null}
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <Slider
            label={s.padding}
            value={values.padding}
            min={0}
            max={30}
            step={1}
            onChange={(value) => set('padding', value)}
          />
          <Slider
            label={s.radius}
            value={values.radius}
            min={0}
            max={100}
            step={1}
            onChange={(value) => set('radius', value)}
          />
          <Slider
            label={s.shadow}
            value={values.shadow}
            min={0}
            max={100}
            step={1}
            onChange={(value) => set('shadow', value)}
          />
          <Segmented
            label={s.bar}
            value={values.bar}
            options={fields.bar.options}
            onChange={(value) => set('bar', value)}
          />
          <Toggle
            label={s.inset}
            checked={values.inset}
            hint={s.insetHelp}
            onChange={(value) => set('inset', value)}
          />
        </div>
      </Pane>

      <Pane title={s.outputTitle}>
        <div className="flex flex-col gap-4">
          <p data-studio-size="" className="font-mono text-xl font-medium text-ink tabular">
            {dimensions}
          </p>
          <Segmented
            label={s.scale}
            value={values.scale}
            options={fields.scale.options}
            hint={s.scaleHelp}
            // Two short labels: each still wide enough for a finger.
            className="[&_label]:min-w-12"
            onChange={(value) => set('scale', value)}
          />
          <Select
            label={s.saveAs}
            value={values.format}
            options={fields.format.options}
            onChange={(value) => set('format', value)}
          />
          {lossy ? (
            <Slider
              label={s.quality}
              value={values.quality}
              min={1}
              max={100}
              step={1}
              hint={s.qualityHelp}
              onChange={(value) => set('quality', value)}
            />
          ) : (
            <p className="text-xs text-ink-faint">{s.losslessNote}</p>
          )}
        </div>
      </Pane>
    </div>
  );
}
