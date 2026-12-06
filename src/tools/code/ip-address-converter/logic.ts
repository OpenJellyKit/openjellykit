import {
  classifyIpv4,
  formatIpv4,
  formatIpv4Binary,
  formatIpv4Hex,
  formatIpv6,
  formatIpv6Expanded,
  ipv4KindLabel,
  ipv4ReverseName,
  ipv4ToMapped,
  isIpv4Mapped,
  parseIpv4,
  parseIpv6,
} from '@/engines/ip-address';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type InputForm = 'dotted' | 'integer' | 'hex' | 'binary' | 'mapped';

const MAX = 2 ** 32 - 1;

/** Works out which form the text is written in and reads the 32-bit value from it. */
export function readAnyIpv4(text: string): { value: number; form: InputForm } {
  const trimmed = text.trim();
  if (trimmed === '') throw new ToolError(s.empty);

  if (trimmed.includes(':')) {
    const { value } = parseIpv6(trimmed);
    if (!isIpv4Mapped(value)) throw new ToolError(s.notMapped(trimmed));
    return { value: Number(value & 0xffffffffn), form: 'mapped' };
  }

  const compact = trimmed.replace(/[\s_]/g, '');
  const binary = /^0b/i.test(compact) ? compact.slice(2) : compact;
  const binaryDigits = binary.replace(/\./g, '');
  const looksBinary =
    /^0b/i.test(compact) ||
    /^[01]{8}(\.[01]{8}){3}$/.test(binary) ||
    (/^[01]+$/.test(binary) && binary.length > 10);
  if (looksBinary) {
    if (!/^[01]+$/.test(binaryDigits)) throw new ToolError(s.unknown(trimmed));
    if (binaryDigits.length !== 32) throw new ToolError(s.binaryLength(binaryDigits.length));
    return { value: parseInt(binaryDigits, 2), form: 'binary' };
  }

  if (trimmed.includes('.')) return { value: parseIpv4(trimmed), form: 'dotted' };

  if (/^0x[0-9a-f]+$/i.test(compact)) {
    const digits = compact.slice(2);
    if (digits.length > 8) throw new ToolError(s.hexTooLong);
    return { value: parseInt(digits, 16), form: 'hex' };
  }

  if (/^\d+$/.test(compact)) {
    const value = Number(compact);
    if (value > MAX) throw new ToolError(s.integerTooLarge(compact));
    return { value, form: 'integer' };
  }

  throw new ToolError(s.unknown(trimmed));
}

const FORM_NAMES: Record<InputForm, string> = {
  dotted: s.formDotted,
  integer: s.formInteger,
  hex: s.formHex,
  binary: s.formBinary,
  mapped: s.formMapped,
};

export function calculate(inputs: Inputs): Readout {
  const { value, form } = readAnyIpv4(inputs.address);
  const dotted = formatIpv4(value);
  const mapped = ipv4ToMapped(value);
  const type = ipv4KindLabel(classifyIpv4(value).kind);
  return {
    summary: { tone: 'ok', text: s.summary(dotted, type) },
    sections: [
      {
        kind: 'rows',
        title: s.forms,
        rows: [
          { label: s.dotted, value: dotted, mono: true, copy: true },
          { label: s.integer, value: String(value), mono: true, copy: true },
          { label: s.hex, value: formatIpv4Hex(value), mono: true, copy: true },
          { label: s.binary, value: formatIpv4Binary(value), mono: true, copy: true },
          { label: s.mapped, value: formatIpv6(mapped), mono: true, copy: true },
          {
            label: s.mappedHex,
            value: formatIpv6(mapped, { mixed: false }),
            mono: true,
            copy: true,
          },
          { label: s.mappedFull, value: formatIpv6Expanded(mapped), mono: true, copy: true },
          { label: s.reverse, value: ipv4ReverseName(value), mono: true, copy: true },
          { label: s.addressType, value: type },
        ],
      },
      { kind: 'note', tone: 'info', text: s.readAs(FORM_NAMES[form]) },
    ],
  };
}
