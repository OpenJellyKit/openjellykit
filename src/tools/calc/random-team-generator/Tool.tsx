'use client';

import { GeneratorShell } from '@/shells';
import { describeTeams, runTeams } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RandomTeamGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={false}
      filename="teams.txt"
      generate={(options) => runTeams(options)}
      detail={(_value, options) => (
        <p className="text-[13px] text-ink-soft">{describeTeams(options)}</p>
      )}
    />
  );
}
