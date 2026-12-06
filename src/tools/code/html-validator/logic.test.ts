import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  activeRules,
  describeHint,
  excerptAt,
  lintHtml,
  lintReadout,
  MAX_FINDINGS,
  prepareHtml,
  RULES,
  type Finding,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const ALL = RULES.map((rule) => rule.id);
const PAGE =
  '<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>T</title></head>\n<body>\n';
const END = '</body>\n</html>\n';

function summary(findings: Finding[]): string[] {
  return findings.map((finding) => `${finding.line}:${finding.column} ${finding.rule}`);
}

describe('activeRules', () => {
  it('turns on every rule but the label rule by default', () => {
    expect(activeRules(defaultValues(fields))).toEqual(
      ALL.filter((id) => id !== 'input-requires-label'),
    );
  });

  it('leaves out the page rules for a fragment', () => {
    const rules = activeRules({ ...defaultValues(fields), scope: 'fragment' });
    expect(rules).not.toContain('doctype-first');
    expect(rules).not.toContain('title-require');
    expect(rules).toContain('tag-pair');
  });

  it('honours each switch', () => {
    const values = defaultValues(fields);
    for (const rule of RULES) {
      const on = activeRules({ ...values, [rule.key]: true });
      const off = activeRules({ ...values, [rule.key]: false });
      expect(on).toContain(rule.id);
      expect(off).not.toContain(rule.id);
    }
  });
});

describe('lintHtml', () => {
  it('finds nothing in a clean page', async () => {
    const result = await lintHtml(`${PAGE}<p>Hello &amp; welcome</p>\n${END}`, ALL);
    expect(result.findings).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.rules).toBe(ALL.length);
    expect(lintReadout(result).summary?.text).toBe(s.clean(ALL.length));
  });

  it('reports an unclosed tag at the right line and column, in its own words', async () => {
    const html = `${PAGE}<div>\n  <p>Text\n</div>\n${END}`;
    const result = await lintHtml(html, ['tag-pair']);
    // The finding points at the <p> that is left open, so the words must say so.
    expect(summary(result.findings)).toEqual(['6:3 tag-pair']);
    expect(result.findings[0]?.message).toBe(s.tagNotClosed('</p>', '6'));
    expect(result.findings[0]?.message).toBe(
      'Missing </p>: the element opened here, on line 6, is still open when an element around it is closed.',
    );
    expect(result.findings[0]?.severity).toBe('error');
  });

  it('reports a closing tag with no opening tag', async () => {
    const result = await lintHtml('<p>a</p></span>', ['tag-pair']);
    expect(result.findings.map((finding) => finding.message)).toEqual([s.tagNoStart('</span>')]);
  });

  it('reports an element never closed before the end', async () => {
    const result = await lintHtml('<section>\n<p>a</p>', ['tag-pair']);
    expect(result.findings[0]?.message).toBe(s.tagNotClosedAtEnd('</section>', '1'));
  });

  it('reports duplicate ids, repeated attributes, missing alt and empty src', async () => {
    const html = [
      '<div id="a"></div>',
      '<span id="a" class="x" class="y"></span>',
      '<img src="p.png">',
      '<img src="" alt="">',
      '<input type="image" src="go.png">',
    ].join('\n');
    const result = await lintHtml(html, [
      'id-unique',
      'attr-no-duplication',
      'alt-require',
      'src-not-empty',
    ]);
    expect(result.findings.map((finding) => [finding.line, finding.rule, finding.message])).toEqual(
      [
        [2, 'id-unique', s.idDuplicate('a')],
        [2, 'attr-no-duplication', s.attrDuplicate('class')],
        [3, 'alt-require', s.altMissing],
        [4, 'src-not-empty', s.srcEmpty('src', 'img')],
        [5, 'alt-require', s.altEmpty('input[type=image]')],
      ],
    );
    // Columns count from 1; an attribute finding points just after the tag name.
    expect(result.findings[0]?.column).toBe(6);
  });

  it('reports the page rules', async () => {
    const result = await lintHtml('<p>x</p>\n<!DOCTYPE html><html><head></head></html>', [
      'doctype-first',
      'title-require',
      'html-lang-require',
      'meta-charset-require',
    ]);
    expect(result.findings.map((finding) => finding.message)).toEqual(
      expect.arrayContaining([s.doctypeFirst, s.titleMissing, s.langMissing, s.charsetMissing]),
    );
    const empty = await lintHtml(
      '<html lang=""><head><title></title><meta charset=""></head></html>',
      ['title-require', 'html-lang-require', 'meta-charset-require'],
    );
    expect(empty.findings.map((finding) => finding.message)).toEqual(
      expect.arrayContaining([s.titleEmpty, s.langEmpty, s.charsetEmpty]),
    );
    const invalid = await lintHtml('<html lang="1"></html>', ['html-lang-require']);
    expect(invalid.findings[0]?.message).toBe(s.langInvalid);
  });

  it('reports stray < and >, obsolete elements, frames and unlabelled fields', async () => {
    const html =
      '<p>a < b > c</p>\n<center>x</center>\n<iframe src="m.html"></iframe>\n<input id="q">';
    const result = await lintHtml(html, [
      'spec-char-escape',
      'tag-no-obsolete',
      'frame-title-require',
      'input-requires-label',
    ]);
    expect(result.findings.map((finding) => finding.message)).toEqual([
      s.specChar('<', '&lt;'),
      s.specChar('>', '&gt;'),
      s.obsolete('center'),
      s.obsolete('center'),
      s.frameTitle('iframe'),
      s.inputNoLabel,
    ]);
  });

  it('does not treat script or style contents as markup', async () => {
    const html = `${PAGE}<script>if (a < b && c > d) { x = "<div>"; }</script>\n<style>a > b { color: red }</style>\n${END}`;
    const result = await lintHtml(html, ALL);
    expect(result.findings).toEqual([]);
  });

  it('keeps line numbers right for CRLF, LF and lone CR, mixed', async () => {
    const html = 'a\r\nb\rc\n<img src="x">\r\n<img src="y">';
    const result = await lintHtml(html, ['alt-require']);
    expect(result.findings.map((finding) => finding.line)).toEqual([4, 5]);
    expect(result.lines).toBe(5);
    expect(prepareHtml('a\r\nb\rc\n')).toBe('a\nb\nc\n');
  });

  it('does not let a comment in the HTML change which rules run', async () => {
    const html = '<!-- htmlhint tag-pair:false,alt-require:true -->\n<div>\n<img src="a.png">';
    const result = await lintHtml(html, ['tag-pair']);
    expect(result.findings.map((finding) => finding.rule)).toEqual(['tag-pair']);
    const disabled = await lintHtml('<!-- htmlhint-disable -->\n<div>', ['tag-pair']);
    expect(disabled.total).toBe(1);
    expect(prepareHtml('<!-- htmlhint x -->')).toHaveLength('<!-- htmlhint x -->'.length);
  });

  it('copes with an unclosed comment and null bytes', async () => {
    const comment = await lintHtml(`${PAGE}<p>a</p>\n<!-- never closed\n<div>`, ALL);
    // The comment swallows the closing tags, so the page is reported as never closed.
    expect(comment.findings.map((finding) => finding.message)).toEqual([
      s.tagNotClosedAtEnd('</body></html>', '4'),
    ]);
    const nul = await lintHtml('<p>\u0000x</p>\n<img src="a\u0000">', ['alt-require', 'tag-pair']);
    expect(summary(nul.findings)).toEqual(['2:5 alt-require']);
    expect(nul.findings[0]?.excerpt).toBe('<img src="a\uFFFD">');
  });

  it('handles a megabyte on one line, listing the first findings and counting the rest', async () => {
    const html = `<p>${'<img src="x.png"> word '.repeat(45_000)}</p>`;
    expect(html.length).toBeGreaterThan(1_000_000);
    const started = Date.now();
    const result = await lintHtml(html, ['alt-require', 'tag-pair']);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(result.total).toBe(45_000);
    expect(result.findings).toHaveLength(MAX_FINDINGS);
    // Like every attribute rule, alt-require points just after the tag name: col 28 + 3.
    expect(result.findings[1]?.column).toBe(31);
    expect(result.findings[0]?.excerpt.length).toBeLessThanOrEqual(74);
    const readout = lintReadout(result);
    expect(
      readout.sections.some(
        (section) => section.kind === 'note' && section.text === s.truncated(MAX_FINDINGS, 45_000),
      ),
    ).toBe(true);
  });

  it('counts columns right for many findings at the end of a line of a megabyte', async () => {
    const images = '<img src=x>'.repeat(800);
    // Image n (from 0) starts after the text and n images of 11 characters; the alt rule points
    // 4 characters on, just after "<img". The 500th listed finding is image 499.
    const plain = await lintHtml('a'.repeat(990_000) + images, ['alt-require']);
    expect(plain.total).toBe(800);
    expect(plain.findings).toHaveLength(MAX_FINDINGS);
    expect(plain.findings.at(-1)?.column).toBe(990_000 + 499 * 11 + 1 + 4);
    // 495,000 emoji are 990,000 UTF-16 units but 495,000 characters.
    const emoji = await lintHtml('😀'.repeat(495_000) + images, ['alt-require']);
    expect(emoji.findings[0]?.column).toBe(495_005);
    expect(emoji.findings.at(-1)?.column).toBe(495_000 + 499 * 11 + 1 + 4);
  });

  it('does not promise that switching off the stray-character rule always ends a slow check', async () => {
    // Each "<!" with no ">" after it makes the tokenizer read to the end of the text, whichever
    // rules are on: a megabyte of them takes minutes with the stray-character rule off too.
    const sample = '<!--'.repeat(4096);
    expect((await lintHtml(sample, ['tag-pair'])).total).toBe(0);
    expect(s.tooSlowDetail).toMatch(/smaller pieces/);
  });

  it('handles Unicode text and a byte order mark', async () => {
    const html = `\uFEFF${PAGE}<p>Olá, 世界 😀 <img src="ü.png"></p>\n${END}`;
    const result = await lintHtml(html, ALL);
    // <img starts at character 14 (the emoji is one character), so just after its name is 18.
    expect(summary(result.findings)).toEqual(['5:18 alt-require']);
  });

  it('counts columns in characters, an emoji or other astral character as one', async () => {
    const result = await lintHtml('😀😀<b>x</i>\n\t𝒜 <img src="a.png">', [
      'tag-pair',
      'alt-require',
    ]);
    // 😀😀<b>x is 6 characters, so </i> starts at column 7; tab, 𝒜 and space put <img at 4.
    expect(summary(result.findings)).toEqual(['1:7 tag-pair', '2:8 alt-require', '2:21 tag-pair']);
    expect(result.findings[0]?.excerpt).toBe('😀😀<b>x</i>');
  });

  it('checks nothing, and says so, with every rule off', async () => {
    const result = await lintHtml('<div>', []);
    expect(result.total).toBe(0);
    expect(lintReadout(result).summary?.text).toBe(s.noRules);
  });

  it('ignores rule ids it does not know', async () => {
    const result = await lintHtml('<DIV>', ['tagname-lowercase']);
    expect(result.rules).toBe(0);
  });

  it('handles empty and whitespace-only input', async () => {
    expect((await lintHtml('', ['tag-pair'])).total).toBe(0);
    expect((await lintHtml('  \n\t\n', ['tag-pair'])).lines).toBe(3);
  });
});

describe('lintReadout', () => {
  it('summarises errors and warnings and lists each finding with its rule name', async () => {
    const result = await lintHtml('<div id="a"></div><div id="a"></div><img src="a.png">', [
      'id-unique',
      'alt-require',
    ]);
    const readout = lintReadout(result);
    expect(readout.summary).toEqual({ tone: 'danger', text: s.found(2, 1, 1) });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toEqual([
      [
        '1',
        '23',
        s.error,
        s.ruleIdUnique,
        s.idDuplicate('a'),
        '…iv id="a"></div><div id="a"></div><img src="a.png">',
      ],
      ['1', '41', s.warning, s.ruleAltRequire, s.altMissing, '…iv id="a"></div><img src="a.png">'],
    ]);
    expect(
      readout.sections.some((section) => section.kind === 'note' && section.text === s.notStandard),
    ).toBe(true);
  });
});

describe('describeHint', () => {
  it('falls back to a sentence naming the rule when the library’s wording changes', () => {
    expect(describeHint('id-unique', 'something else', '')).toBe(s.ruleProblem(s.ruleIdUnique));
    expect(describeHint('tag-pair', 'something else', '')).toBe(s.tagPairOther);
    expect(describeHint('src-not-empty', '?', '')).toBe(s.ruleProblem(s.ruleSrcNotEmpty));
    expect(describeHint('spec-char-escape', '?', '')).toBe(s.ruleProblem(s.ruleSpecCharEscape));
    expect(describeHint('unknown-rule', '?', '')).toBe(s.ruleProblem('unknown-rule'));
  });

  it('keeps hostile values as plain text', () => {
    expect(describeHint('id-unique', 'The id value [ __proto__ ] must be unique.', '')).toBe(
      s.idDuplicate('__proto__'),
    );
  });
});

describe('excerptAt', () => {
  it('cuts around the column and marks what was cut', () => {
    expect(excerptAt('short', 1)).toBe('short');
    const long = 'x'.repeat(200);
    const piece = excerptAt(long, 100);
    expect(piece.startsWith('…')).toBe(true);
    expect(piece.endsWith('…')).toBe(true);
  });
});
