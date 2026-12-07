'use client';

import { cx } from '@/lib/cx';
import type { FieldValues } from '@/lib/fields';
import { formatNumber } from '@/lib/format';
import { GeneratorShell } from '@/shells';
import { entropyBits, generatePassword, strengthOf } from './logic';
import { fields } from './options';
import { estimateCrackTime } from './strength';
import { s } from './strings';

const BAR_TONE = { danger: 'bg-danger', warn: 'bg-warn', ok: 'bg-ok' } as const;

function StrengthDetail({ options }: { options: FieldValues<typeof fields> }) {
  const bits = entropyBits(options);
  const strength = strengthOf(bits);
  const crackTime = estimateCrackTime(bits);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-ink">{strength.label}</span>
        <span className="font-mono text-xs text-ink-soft tabular">
          {formatNumber(bits, 0)} {s.bitsOfEntropy}
        </span>
      </div>
      <div
        role="meter"
        aria-label={s.passwordStrength}
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={strength.level}
        aria-valuetext={strength.label}
        className="grid grid-cols-4 gap-1"
      >
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={cx(
              'h-1.5 rounded-full',
              step <= strength.level ? BAR_TONE[strength.tone] : 'bg-sunken',
            )}
          />
        ))}
      </div>
      <p className="text-[13px] text-ink-soft">
        {s.estimatedTimeToCrackOffline} <span className="font-medium text-ink">{crackTime}</span>
      </p>
    </div>
  );
}

export default function PasswordGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.password}
      bulk={{ default: 1, max: 100 }}
      filename="passwords.txt"
      generate={(options) => generatePassword(options)}
      headline={(passwords, options) =>
        s.made(passwords.length, options.length, formatNumber(entropyBits(options), 0))
      }
      detail={(_password, options) => <StrengthDetail options={options} />}
    />
  );
}
