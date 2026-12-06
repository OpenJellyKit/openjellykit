'use client';

import { GeneratorShell } from '@/shells';
import { CopyButton } from '@/ui';
import { generateCurl, multilineOrNull } from './logic';
import { fields, type CurlGeneratorOptions } from './options';
import { s } from './strings';

function MultilineCommand({ options }: { options: CurlGeneratorOptions }) {
  const command = multilineOrNull(options);
  if (command === null) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-ink-soft">{s.multilineTitle}</span>
        <CopyButton text={command} label={s.copyMultiline} variant="ghost" />
      </div>
      <pre
        tabIndex={0}
        aria-label={s.multilineTitle}
        className="overflow-x-auto rounded-md border border-line bg-sunken px-4 py-3 font-mono text-sm leading-relaxed text-ink"
      >
        {command}
      </pre>
    </div>
  );
}

export default function CurlGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      bulk={false}
      filename="request.sh"
      generate={(options) => generateCurl(options)}
      detail={(_value, options) => <MultilineCommand options={options} />}
    />
  );
}
