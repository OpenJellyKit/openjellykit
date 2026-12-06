'use client';

import { VisualShell } from '@/shells';
import { buildCss, buildHtml, childCount } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/** Its own class, so the preview's rules can never touch the rest of the page. */
const PREVIEW_CLASS = 'css-loader-preview';

const NAMES: Record<Options['style'], string> = {
  ring: s.ring,
  'dual-ring': s.dualRing,
  dots: s.dots,
  bars: s.bars,
  pulse: s.pulse,
  progress: s.progress,
};

function Preview({ values }: { values: Options }) {
  const children = childCount(values.style);
  return (
    <div
      role="img"
      aria-label={s.alt(NAMES[values.style].toLowerCase())}
      className="flex min-h-72 w-full items-center justify-center overflow-hidden rounded-md p-6"
      style={{ background: values.background }}
    >
      {/* Generated from validated numbers and hex colors only, never from typed text. */}
      <style>{buildCss(values, PREVIEW_CLASS)}</style>
      <div aria-hidden="true" className={values.style === 'progress' ? 'w-4/5' : undefined}>
        <div className={PREVIEW_CLASS}>
          {Array.from({ length: children }, (_, index) => (
            <span key={index} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function CssLoaderGenerator() {
  return (
    <VisualShell
      fields={fields}
      preview={(values) => <Preview values={values} />}
      code={(values) => [
        { label: s.htmlLabel, text: buildHtml(values, s.defaultLabel), filename: 'loader.html' },
        { label: 'CSS', text: buildCss(values), filename: 'loader.css' },
      ]}
    />
  );
}
