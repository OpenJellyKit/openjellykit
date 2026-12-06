'use client';

import { GeneratorShell } from '@/shells';
import { CopyButton } from '@/ui';
import { generateColor, readGenerated } from './logic';
import { fields } from './options';
import { s } from './strings';

function Detail({ value }: { value: string }) {
  const color = readGenerated(value);
  if (!color) return null;
  return (
    <div className="flex flex-col gap-3">
      {/* The swatch color is the result itself, so it is an inline style. */}
      <div
        role="img"
        aria-label={s.swatchOf(color.hex)}
        className="h-24 w-full rounded-md border border-line"
        style={{ background: color.hex }}
      />
      <dl className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
        {(
          [
            ['HEX', color.hex],
            ['RGB', color.rgb],
            ['HSL', color.hsl],
          ] as const
        ).map(([label, text]) => (
          <div key={label} className="contents">
            <dt className="label-caps text-ink-soft">{label}</dt>
            <dd className="truncate font-mono text-sm text-ink">{text}</dd>
            <dd>
              <CopyButton text={text} what={label} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function RandomColorGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      bulk={{ default: 1, max: 100 }}
      filename="colors.txt"
      persist="hash"
      generate={(options) => generateColor(options)}
      detail={(value) => <Detail value={value} />}
    />
  );
}
