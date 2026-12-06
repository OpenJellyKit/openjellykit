import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  applyUmask,
  bitsOf,
  chmodReadout,
  modeOf,
  parseMode,
  parseUmask,
  toChmodExpression,
  toOctal,
  toSymbolic,
} from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);

describe('modeOf and bitsOf', () => {
  it('starts at 755', () => {
    expect(toOctal(modeOf(base))).toBe('755');
  });

  it('round-trips every one of the 4096 modes', () => {
    for (let mode = 0; mode <= 0o7777; mode += 1) {
      expect(modeOf(bitsOf(mode))).toBe(mode);
      expect(parseMode(toOctal(mode))).toBe(mode);
      expect(parseMode(toSymbolic(mode))).toBe(mode);
      expect(parseMode(toChmodExpression(mode), 0o7777)).toBe(mode);
    }
  });
});

describe('toSymbolic', () => {
  it('matches what ls -l prints', () => {
    expect(toSymbolic(0o755)).toBe('rwxr-xr-x');
    expect(toSymbolic(0o644)).toBe('rw-r--r--');
    expect(toSymbolic(0o000)).toBe('---------');
    expect(toSymbolic(0o4755)).toBe('rwsr-xr-x');
    expect(toSymbolic(0o2755)).toBe('rwxr-sr-x');
    expect(toSymbolic(0o1777)).toBe('rwxrwxrwt');
    expect(toSymbolic(0o4644)).toBe('rwSr--r--');
    expect(toSymbolic(0o1666)).toBe('rw-rw-rwT');
    expect(toSymbolic(0o7777)).toBe('rwsrwsrwt');
  });

  it('writes octal with a fourth digit only when needed', () => {
    expect(toOctal(0)).toBe('000');
    expect(toOctal(0o7)).toBe('007');
    expect(toOctal(0o1000)).toBe('1000');
    expect(toOctal(0o4755)).toBe('4755');
  });

  it('writes absolute chmod expressions', () => {
    expect(toChmodExpression(0o755)).toBe('u=rwx,g=rx,o=rx');
    expect(toChmodExpression(0o4750)).toBe('u=rwxs,g=rx,o=');
    expect(toChmodExpression(0o1777)).toBe('u=rwx,g=rwx,o=rwxt');
  });
});

describe('parseMode', () => {
  it('reads octal, with or without a leading zero', () => {
    expect(parseMode('644')).toBe(0o644);
    expect(parseMode(' 0644 ')).toBe(0o644);
    expect(parseMode('7')).toBe(0o7);
    expect(parseMode('2775')).toBe(0o2775);
  });

  it('reads ls -l listings, with or without the type letter', () => {
    expect(parseMode('-rwxr-xr-x')).toBe(0o755);
    expect(parseMode('drwxrwsr-t')).toBe(0o3775);
    expect(parseMode('rw-r--r--')).toBe(0o644);
    expect(parseMode('--S--S--T')).toBe(0o7000);
  });

  it('applies chmod expressions to the current mode', () => {
    expect(parseMode('u+x', 0o644)).toBe(0o744);
    expect(parseMode('go-w', 0o777)).toBe(0o755);
    expect(parseMode('a=r,u+w', 0o777)).toBe(0o644);
    expect(parseMode('+x', 0o644)).toBe(0o755);
    expect(parseMode('o=', 0o777)).toBe(0o770);
    expect(parseMode('u+s,g+s', 0o755)).toBe(0o6755);
    expect(parseMode('o+s', 0o755)).toBe(0o755);
    expect(parseMode('+t', 0o777)).toBe(0o1777);
    expect(parseMode('a+X', 0o644)).toBe(0o644);
    expect(parseMode('a+X', 0o744)).toBe(0o755);
    expect(parseMode('u=rw-x', 0o777)).toBe(0o677);
  });

  it('refuses anything else with a message', () => {
    expect(() => parseMode('')).toThrow('Type a mode first.');
    expect(() => parseMode('888')).toThrow(
      '“888” is not a mode. Use octal such as 755, a listing such as rwxr-xr-x, or an expression such as u+x.',
    );
    for (const bad of ['17777', 'rwxrwxrw', 'u+q', 'z+x', 'u', '٧٥٥', '__proto__', 'u+x,'])
      expect(() => parseMode(bad), bad).toThrow(ToolError);
  });

  it('copes with a huge expression quickly', () => {
    const long = Array.from({ length: 50_000 }, () => 'u+x').join(',');
    expect(parseMode(long, 0)).toBe(0o100);
  });
});

describe('umask', () => {
  it('gives the usual defaults', () => {
    expect(applyUmask(parseUmask('022'))).toEqual({ file: 0o644, directory: 0o755 });
    expect(applyUmask(parseUmask('0002'))).toEqual({ file: 0o664, directory: 0o775 });
    expect(applyUmask(parseUmask('077'))).toEqual({ file: 0o600, directory: 0o700 });
    expect(applyUmask(parseUmask('0'))).toEqual({ file: 0o666, directory: 0o777 });
  });

  it('refuses a umask that is not octal', () => {
    expect(() => parseUmask('09')).toThrow(
      '“09” is not a umask. Use one to four octal digits, such as 022.',
    );
    expect(() => parseUmask('')).toThrow(ToolError);
  });
});

describe('chmodReadout', () => {
  it('leads with octal and symbolic and gives both commands', () => {
    const readout = chmodReadout(base);
    expect(readout.summary?.text).toBe('755 is rwxr-xr-x');
    const commands = readout.sections[1];
    expect(commands?.kind === 'rows' && commands.rows.map((row) => row.value)).toEqual([
      'chmod 755 file',
      'chmod u=rwx,g=rx,o=rx file',
      '-rwxr-xr-x',
    ]);
    expect(readout.sections.some((section) => section.kind === 'note')).toBe(false);
  });

  it('warns about world-writable and special bits', () => {
    const readout = chmodReadout({ ...base, ow: true, setuid: true, ux: false });
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes).toHaveLength(3);
  });

  it('shows what the umask does', () => {
    const readout = chmodReadout({ ...base, umask: '027' });
    const umask = readout.sections[3];
    expect(umask?.kind === 'rows' && umask.title).toBe('With umask 027');
    expect(umask?.kind === 'rows' && umask.rows[0]?.value).toBe('640  -rw-r-----');
    expect(umask?.kind === 'rows' && umask.rows[1]?.value).toBe('750  drwxr-x---');
    expect(umask?.kind === 'rows' && umask.rows[2]?.value).toBe('022');
  });
});
