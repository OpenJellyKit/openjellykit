'use client';

import { useEffect, useState } from 'react';
import { cx } from '@/lib/cx';
import type { FieldValues } from '@/lib/fields';
import { formatNumber } from '@/lib/format';
import { GeneratorShell } from '@/shells';
import { entropyBits, generatePassword, strengthOf } from './logic';
import { estimateCrackTime } from './strength';
import { s } from './strings';
import { fields } from './options';

const BAR_TONE = { danger: 'bg-danger', warn: 'bg-warn', ok: 'bg-ok' } as const;

function StrengthDetail({
  password,
  options,
}: {
  password: string;
  options: FieldValues<typeof fields>;
}) {
  const bits = entropyBits(options);
  const strength = strengthOf(bits);
  const [estimate, setEstimate] = useState<{ password: string; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    estimateCrackTime(password).then(
      (text) => alive && setEstimate({ password, text }),
      () => alive && setEstimate({ password, text: s.unavailable }),
    );
    return () => {
      alive = false;
    };
  }, [password]);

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
        {s.estimatedTimeToCrackOffline}{' '}
        <span className="font-medium text-ink">
          {estimate?.password === password ? estimate.text : s.calculating}
        </span>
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
      detail={(password, options) => <StrengthDetail password={password} options={options} />}
    />
  );
}
