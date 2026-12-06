'use client';

import { CalculatorShell } from '@/shells';
import { bars, netWorth, netWorthReadout, type Bar } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

function BarGroup({ title, items, fill }: { title: string; items: Bar[]; fill: string }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-3">
      <h4 className="text-sm font-semibold text-ink">{title}</h4>
      <ul className="mt-2 space-y-2">
        {items.map((bar) => (
          <li key={bar.key} className="text-sm text-ink-soft">
            <span className="block break-words">{bar.label}</span>
            <span aria-hidden="true" className="mt-1 block h-2.5 w-full rounded-full bg-sunken">
              <span
                className={`block h-full rounded-full ${fill}`}
                style={{ width: `${Math.max(bar.width * 100, 0.5)}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Breakdown({ values }: { values: Inputs }) {
  const { assets, liabilities } = bars(netWorth(values));
  if (assets.length === 0 && liabilities.length === 0) return null;
  return (
    <section className="rounded-lg border border-line bg-surface p-4">
      <h3 className="text-base font-semibold text-ink">{s.chart}</h3>
      <p className="mt-1 text-sm text-ink-soft">{s.chartNote}</p>
      <BarGroup title={s.assetsTitle} items={assets} fill="bg-accent" />
      <BarGroup title={s.liabilitiesTitle} items={liabilities} fill="bg-danger" />
    </section>
  );
}

export default function NetWorthCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={netWorthReadout}
      persist="none"
      resultExtra={(values) => <Breakdown values={values} />}
    />
  );
}
