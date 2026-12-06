import { describe, expect, it } from 'vitest';
import { parseXml } from '@/engines/xml-markup';
import type { ReadoutSection } from '@/lib/readout';
import { excerpt, inspect } from './logic';
import { s } from './strings';

function section<K extends ReadoutSection['kind']>(
  sections: ReadoutSection[],
  kind: K,
): Extract<ReadoutSection, { kind: K }> {
  const found = sections.find((candidate) => candidate.kind === kind);
  if (!found) throw new Error(`no ${kind} section`);
  return found as Extract<ReadoutSection, { kind: K }>;
}

describe('xml-validator inspect', () => {
  it('reports a well-formed document with its figures', () => {
    const readout = inspect(
      '<?xml version="1.0" encoding="ISO-8859-1"?>\n<a xmlns="urn:a"><b k="1" j="2"/><b><!-- c --><![CDATA[x]]></b></a>',
    );
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'Well-formed XML. The root element is <a>.',
    });
    expect(section(readout.sections, 'stats').stats.map((stat) => stat.value)).toEqual([
      '3',
      '3',
      '2 levels',
      '2',
    ]);
    const rows = section(readout.sections, 'rows').rows;
    expect(rows.map((row) => row.value)).toEqual([
      'a',
      '1.0',
      'ISO-8859-1',
      'None',
      '1',
      '1',
      '1',
      '0',
    ]);
    expect(readout.sections.at(-1)).toEqual({ kind: 'note', tone: 'info', text: s.scope });
  });

  it('says when nothing was declared', () => {
    const rows = section(inspect('<only/>').sections, 'rows').rows;
    expect(rows[1]?.value).toBe('Not declared');
    expect(rows[2]?.value).toBe('Not declared');
  });

  it('warns when entities could not be checked', () => {
    const readout = inspect('<!DOCTYPE x SYSTEM "x.dtd"><x>&custom;</x>');
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: s.entitiesUnchecked,
    });
  });

  it('points to the first error in the sample, with the line shown', () => {
    const readout = inspect(s.sample);
    expect(readout.summary).toEqual({
      tone: 'danger',
      text: 'Not well-formed: the first problem is on line 11, column 31.',
    });
    expect(section(readout.sections, 'rows').rows[0]?.value).toBe(
      'Found </notes> where </note> was expected (it was opened on line 11).',
    );
    expect(section(readout.sections, 'code').text).toBe(
      [
        ' 9 |     <item sku="MUG-11" qty="1">Stoneware mug &amp; lid</item>',
        '10 |   </items>',
        '11 |   <note>Leave at the side door</notes>',
        '   |                               ^',
      ].join('\n'),
    );
  });

  it('reports empty input without an excerpt', () => {
    const readout = inspect('   ');
    expect(readout.summary?.tone).toBe('danger');
    expect(section(readout.sections, 'rows').rows[0]?.value).toBe('There is no XML here yet.');
    expect(readout.sections.some((candidate) => candidate.kind === 'code')).toBe(false);
  });

  it('handles Unicode and Windows line endings in the excerpt', () => {
    const text = '<a>\r\n<b>日本 🎉 & x</b>\r\n</a>';
    const readout = inspect(text);
    expect(readout.summary?.text).toBe(
      'Not well-formed: the first problem is on line 2, column 9.',
    );
    expect(section(readout.sections, 'code').text).toBe(
      '1 | <a>\n2 | <b>日本 🎉 & x</b>\n  |         ^',
    );
  });

  it('keeps the error in view on a very long line', () => {
    const text = `<r>${'<i>x</i>'.repeat(2000)}<bad attr></r>`;
    const result = parseXml(text);
    if (result.ok) throw new Error('expected a problem');
    const shown = excerpt(text, result.problem).split('\n');
    expect(shown[0]?.length).toBeLessThanOrEqual(4 + 160);
    const caret = shown[1]?.indexOf('^') ?? -1;
    expect(shown[0]?.slice(caret, caret + 1)).toBe('>');
  });

  it('copes with a large document', () => {
    const big = `<list>${'<entry id="7">value</entry>'.repeat(100_000)}</list>`;
    expect(section(inspect(big).sections, 'stats').stats[0]?.value).toBe('100,001');
  });
});
