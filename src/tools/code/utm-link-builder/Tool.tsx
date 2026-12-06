'use client';

import { GeneratorShell } from '@/shells';
import { buildUtmUrl } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function UtmLinkBuilder() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      bulk={false}
      filename="campaign-link.txt"
      persist="hash"
      generate={(options) => buildUtmUrl(options)}
    />
  );
}
