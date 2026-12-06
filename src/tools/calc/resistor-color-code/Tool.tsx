'use client';

import { CalculatorShell } from '@/shells';
import { COLOR_NAME, calculate, decode, encode, type Color, type Reading } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

/** How each band is painted. These are the band colors themselves, so they are data, not theme tokens. */
const PAINT: Record<Color, string> = {
  black: '#1a1a1a',
  brown: '#7b4a2a',
  red: '#d22d2d',
  orange: '#f07c12',
  yellow: '#f5cf1d',
  green: '#2f9a45',
  blue: '#2563c9',
  violet: '#7d3cb5',
  grey: '#8a8a8a',
  white: '#f7f7f7',
  gold: '#c5a03a',
  silver: '#bfc3c7',
  none: 'transparent',
};

function readingOf(values: Inputs): Reading | null {
  try {
    return values.mode === 'decode' ? decode(values) : encode(values);
  } catch {
    return null;
  }
}

function Bands({ reading }: { reading: Reading }) {
  const names = s.colorList(reading.bands.map((band) => COLOR_NAME[band.color]));
  return (
    <div
      role="img"
      aria-label={s.swatchLabel(names)}
      className="mt-4 flex items-center justify-center"
    >
      <div className="h-1 w-8 bg-line" />
      <div
        className="flex h-14 items-stretch gap-2 rounded-full border border-line px-6"
        style={{ background: '#e8d2a6' }}
      >
        {reading.bands.map((band, index) => (
          <div
            // Bands repeat colors, so the position is the identity.
            key={index}
            className={band.role === 'tolerance' ? 'ml-3 w-3' : 'w-3'}
            style={{ background: PAINT[band.color], boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.25)' }}
          />
        ))}
      </div>
      <div className="h-1 w-8 bg-line" />
    </div>
  );
}

export default function ResistorColorCode() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.input}
      resultTitle={s.result}
      compute={calculate}
      resultExtra={(values) => {
        const reading = readingOf(values);
        return reading ? <Bands reading={reading} /> : null;
      }}
    />
  );
}
