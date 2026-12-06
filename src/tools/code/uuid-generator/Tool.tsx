'use client';

import { GeneratorShell } from '@/shells';
import { generateUuid } from './logic';
import { fields } from './options';

export default function UuidGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun="UUID"
      bulk={{ default: 5, max: 500 }}
      filename="uuids.txt"
      generate={(options) => generateUuid(options)}
    />
  );
}
