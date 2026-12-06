'use client';

import { useSyncExternalStore } from 'react';
import { toStyleObject } from '@/engines/css-effects';
import { VisualShell } from '@/shells';
import { Notice } from '@/ui';
import {
  backdrop,
  buildCss,
  cardTextColor,
  fallbackBackground,
  filterValue,
  glassProperties,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function supportsBackdrop(): boolean {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false;
  return (
    CSS.supports('backdrop-filter', 'blur(1px)') ||
    CSS.supports('-webkit-backdrop-filter', 'blur(1px)')
  );
}

const noSubscription = () => () => {};

function useBackdropSupport(): boolean {
  return useSyncExternalStore(noSubscription, supportsBackdrop, () => true);
}

function Preview({ values, supported }: { values: Options; supported: boolean }) {
  const properties = glassProperties(values);
  const style = toStyleObject(
    supported ? properties : { ...properties, background: fallbackBackground(values) },
  );
  return (
    // The scene and the card's styles are the tool's output, so they are inline styles.
    <div
      className="flex min-h-80 w-full items-center justify-center rounded-md p-6 sm:min-h-96"
      style={{ background: backdrop(values) }}
    >
      <div
        role="img"
        aria-label={s.alt(filterValue(values))}
        className="w-full max-w-sm p-6"
        style={{ ...style, color: cardTextColor(values) }}
      >
        <p aria-hidden="true" className="text-lg font-semibold">
          {s.cardTitle}
        </p>
        <p aria-hidden="true" className="mt-2 text-sm">
          {s.cardText}
        </p>
      </div>
    </div>
  );
}

export default function GlassmorphismGenerator() {
  const supported = useBackdropSupport();
  return (
    <VisualShell
      fields={fields}
      preview={(values) => <Preview values={values} supported={supported} />}
      code={(values) => [{ label: 'CSS', text: buildCss(values), filename: 'glass.css' }]}
      footer={() => (supported ? null : <Notice tone="warn">{s.unsupported}</Notice>)}
    />
  );
}
