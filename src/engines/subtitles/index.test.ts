import { describe, expect, it } from 'vitest';
import {
  balanceTags,
  cuesFromLines,
  detectSubtitleFormat,
  formatTimestamp,
  mapCues,
  offsetMap,
  parseSubtitles,
  parseTimeInput,
  parseTimestamp,
  retimeSubtitles,
  syncPointMap,
  writeSubtitles,
} from './index';

const SRT = `1
00:00:01,000 --> 00:00:04,000
Hello, <i>world</i>!

2
00:00:05,500 --> 00:00:07,250
Two lines
— second 🎬 日本語
`;

const VTT = `WEBVTT - a title

NOTE this is a comment

intro
00:01.000 --> 00:04.000 align:start line:0
<v Anna>Fish &amp; chips</v> &lt;3

00:00:05.500 --> 00:00:07.250
<c.yellow>Two</c> <i>lines</i>
`;

const ASS = `[Script Info]
Title: test
ScriptType: v4.00+

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,20,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,2,2,10,10,10,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Comment: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,a note
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0,0,0,,{\\an8\\i1}Hello,{\\i0} world\\Nline two
Dialogue: 0,0:00:05.50,0:00:07.25,Default,Bob,0,0,0,,{\\bord2\\b1}Bold{\\b0} {\\p1}m 0 0 l 10 10{\\p0}end
`;

describe('timestamps', () => {
  it('reads each format’s time', () => {
    expect(parseTimestamp('00:01:02,500')).toBe(62_500);
    expect(parseTimestamp('00:01:02.500')).toBe(62_500);
    expect(parseTimestamp('01:02.500')).toBe(62_500);
    expect(parseTimestamp('1:02:03.45')).toBe(3_723_450);
    expect(parseTimestamp('0:00:00.5')).toBe(500);
    expect(parseTimestamp('123:00:00,000')).toBe(123 * 3_600_000);
    expect(parseTimestamp('nope')).toBeNull();
    expect(parseTimestamp('')).toBeNull();
  });

  it('writes each format’s time', () => {
    expect(formatTimestamp(62_500, 'srt')).toBe('00:01:02,500');
    expect(formatTimestamp(62_500, 'vtt')).toBe('00:01:02.500');
    expect(formatTimestamp(3_723_456, 'ass')).toBe('1:02:03.46');
    expect(formatTimestamp(3_599_999, 'ass')).toBe('1:00:00.00');
    expect(formatTimestamp(-5, 'srt')).toBe('00:00:00,000');
    expect(formatTimestamp(100 * 3_600_000, 'vtt')).toBe('100:00:00.000');
  });

  it('reads signed times people type', () => {
    expect(parseTimeInput('2.5')).toBe(2500);
    expect(parseTimeInput('-1,25')).toBe(-1250);
    expect(parseTimeInput('+90s')).toBe(90_000);
    expect(parseTimeInput('−0.5')).toBe(-500);
    expect(parseTimeInput('-00:00:01,200')).toBe(-1200);
    expect(parseTimeInput(' 1:02.5 ')).toBe(62_500);
    expect(parseTimeInput('-0')).toBe(0);
    expect(Object.is(parseTimeInput('-0'), -0)).toBe(false);
    expect(() => parseTimeInput('')).toThrow('Enter a time.');
    expect(() => parseTimeInput('abc')).toThrow('“abc” is not a time.');
    expect(() => parseTimeInput('99999999')).toThrow('too large');
  });
});

describe('detectSubtitleFormat', () => {
  it('tells the formats apart', () => {
    expect(detectSubtitleFormat(SRT)).toBe('srt');
    expect(detectSubtitleFormat(VTT)).toBe('vtt');
    expect(detectSubtitleFormat(`﻿${VTT}`)).toBe('vtt');
    expect(detectSubtitleFormat(ASS)).toBe('ass');
    expect(detectSubtitleFormat('Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,hi')).toBe(
      'ass',
    );
    expect(detectSubtitleFormat('just some words')).toBeNull();
    expect(detectSubtitleFormat('WEBVTTX')).toBeNull();
  });

  it('reads SubRip whose dialogue starts a line with “Dialogue:”', () => {
    const srt = '1\n00:00:01,000 --> 00:00:02,000\nDialogue: none at all.\n';
    expect(detectSubtitleFormat(srt)).toBe('srt');
    expect(parseSubtitles(srt).cues).toEqual([
      { start: 1000, end: 2000, text: 'Dialogue: none at all.' },
    ]);
  });
});

describe('parseSubtitles', () => {
  it('reads SubRip', () => {
    const { format, cues, skipped } = parseSubtitles(SRT);
    expect(format).toBe('srt');
    expect(skipped).toBe(0);
    expect(cues).toEqual([
      { start: 1000, end: 4000, text: 'Hello, <i>world</i>!' },
      { start: 5500, end: 7250, text: 'Two lines\n— second 🎬 日本語' },
    ]);
  });

  it('reads SubRip with CRLF, no blank lines, dot fractions and stray tags', () => {
    const messy =
      '1\r\n00:00:01.000 --> 00:00:02.000\r\n{\\an8}<font color="#ff0000">Red</font> <B>bold</B>\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\n<i>open';
    expect(parseSubtitles(messy).cues).toEqual([
      { start: 1000, end: 2000, text: 'Red <b>bold</b>' },
      { start: 3000, end: 4000, text: '<i>open</i>' },
    ]);
  });

  it('skips a cue that ends before it starts', () => {
    const result = parseSubtitles(
      '1\n00:00:05,000 --> 00:00:01,000\nbad\n\n2\n00:00:06,000 --> 00:00:07,000\nok\n',
    );
    expect(result.skipped).toBe(1);
    expect(result.cues).toHaveLength(1);
  });

  it('reads WebVTT, decoding entities and dropping voices, classes and notes', () => {
    const { format, cues } = parseSubtitles(VTT);
    expect(format).toBe('vtt');
    expect(cues).toEqual([
      { start: 1000, end: 4000, text: 'Fish & chips <3' },
      { start: 5500, end: 7250, text: 'Two <i>lines</i>' },
    ]);
  });

  it('reads ASS, keeping italics and bold, dropping drawings, comments and positions', () => {
    const { format, cues } = parseSubtitles(ASS);
    expect(format).toBe('ass');
    expect(cues).toEqual([
      { start: 1000, end: 4000, text: '<i>Hello,</i> world\nline two' },
      { start: 5500, end: 7250, text: '<b>Bold</b> end' },
    ]);
  });

  it('reads SSA v4 with a Marked column and a custom column order', () => {
    const ssa = `[Script Info]\nScriptType: v4.00\n\n[Events]\nFormat: Marked, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: Marked=0,0:00:02.00,0:00:03.00,Default,,0000,0000,0000,,Commas, kept, here\n`;
    expect(parseSubtitles(ssa).cues).toEqual([
      { start: 2000, end: 3000, text: 'Commas, kept, here' },
    ]);
    const reordered = `[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,hi\n`;
    expect(parseSubtitles(reordered).cues).toEqual([{ start: 1000, end: 2000, text: 'hi' }]);
  });

  it('says plainly what is wrong', () => {
    expect(() => parseSubtitles('')).toThrow('does not look like');
    expect(() => parseSubtitles('hello there')).toThrow('does not look like');
    expect(() => parseSubtitles('WEBVTT\n\nno cues')).toThrow('No cues');
    expect(() => parseSubtitles('[Script Info]\nTitle: x\n')).toThrow('no [Events]');
    expect(() => parseSubtitles('[Events]\nFormat: Layer, Text\nDialogue: 0,hi\n')).toThrow(
      'no [Events]',
    );
  });

  it('ignores a key named __proto__ and other hostile text', () => {
    const { cues } = parseSubtitles(
      '1\n00:00:01,000 --> 00:00:02,000\n__proto__ <script>x</script>\n',
    );
    expect(cues[0]?.text).toBe('__proto__ x');
  });

  it('reads a large file quickly', () => {
    const blocks: string[] = [];
    for (let k = 0; k < 50_000; k += 1) {
      blocks.push(
        `${k + 1}\n${formatTimestamp(k * 2000, 'srt')} --> ${formatTimestamp(k * 2000 + 1500, 'srt')}\nLine ${k}`,
      );
    }
    const started = performance.now();
    const { cues } = parseSubtitles(blocks.join('\n\n'));
    expect(cues).toHaveLength(50_000);
    expect(cues.at(-1)).toEqual({
      start: 49_999 * 2000,
      end: 49_999 * 2000 + 1500,
      text: 'Line 49999',
    });
    expect(performance.now() - started).toBeLessThan(5000);
  });

  it('recognises a file with a long run of blank lines without stalling', () => {
    // Quadratic in the run's length before the fix: minutes for this input, not milliseconds.
    const blank = '\n'.repeat(200_000);
    const started = performance.now();
    expect(detectSubtitleFormat(`x${blank}x`)).toBeNull();
    expect(detectSubtitleFormat(`x${blank}00:00:01,000 --> 00:00:02,000\nhi`)).toBe('srt');
    expect(detectSubtitleFormat(`x${blank}[Events]`)).toBe('ass');
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('balanceTags', () => {
  it('closes, drops and re-nests', () => {
    expect(balanceTags('<i>a')).toBe('<i>a</i>');
    expect(balanceTags('a</b>')).toBe('a');
    expect(balanceTags('<i><b>x</i>y</b>')).toBe('<i><b>x</b></i><b>y</b>');
    expect(balanceTags('<i><i>x</i>')).toBe('<i>x</i>');
    expect(balanceTags('<i></i>plain')).toBe('plain');
  });
});

describe('writeSubtitles', () => {
  const cues = [
    { start: 1000, end: 4000, text: 'Fish & <i>chips</i> <3' },
    { start: 5500, end: 7255, text: 'Line {one}\n\nLine --> two' },
  ];

  it('writes SubRip', () => {
    expect(writeSubtitles(cues, 'srt')).toBe(
      '1\n00:00:01,000 --> 00:00:04,000\nFish & <i>chips</i> <3\n\n2\n00:00:05,500 --> 00:00:07,255\nLine {one}\nLine -> two\n',
    );
  });

  it('writes WebVTT with escaped text', () => {
    expect(writeSubtitles(cues, 'vtt')).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nFish &amp; <i>chips</i> &lt;3\n\n00:00:05.500 --> 00:00:07.255\nLine {one}\nLine --&gt; two\n',
    );
  });

  it('writes ASS with override tags and centiseconds', () => {
    const out = writeSubtitles(cues, 'ass');
    expect(out).toContain(
      '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n',
    );
    expect(out).toContain(
      'Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0,0,0,,Fish & {\\i1}chips{\\i0} <3\n',
    );
    expect(out).toContain(
      'Dialogue: 0,0:00:05.50,0:00:07.26,Default,,0,0,0,,Line \\{one\\}\\N\\NLine --> two\n',
    );
  });

  it('writes plain text, one line per cue', () => {
    expect(writeSubtitles(cues, 'txt')).toBe('Fish & chips <3\nLine {one} Line --> two\n');
    expect(writeSubtitles([], 'txt')).toBe('');
  });

  it('round-trips through every format', () => {
    const original = parseSubtitles(SRT).cues;
    for (const format of ['srt', 'vtt', 'ass'] as const) {
      const again = parseSubtitles(writeSubtitles(original, format)).cues;
      expect(again).toEqual(original);
    }
  });

  it('round-trips braces through ASS', () => {
    const cues = [{ start: 0, end: 1000, text: 'a {x} b }{ <i>c</i>' }];
    expect(parseSubtitles(writeSubtitles(cues, 'ass')).cues).toEqual(cues);
  });
});

describe('cuesFromLines', () => {
  it('makes back-to-back cues from lines', () => {
    expect(cuesFromLines('One\n\n  Two 🎉 \r\nThree', 2000)).toEqual([
      { start: 0, end: 2000, text: 'One' },
      { start: 2000, end: 4000, text: 'Two 🎉' },
      { start: 4000, end: 6000, text: 'Three' },
    ]);
    expect(() => cuesFromLines('  \n ', 1000)).toThrow('no text');
    expect(() => cuesFromLines('a', 0)).toThrow('more than zero');
  });
});

describe('time maps', () => {
  it('offsets', () => {
    expect(offsetMap(-1500)(4000)).toBe(2500);
  });

  it('maps through two sync points', () => {
    const { map, scale } = syncPointMap({
      from1: 10_000,
      to1: 12_000,
      from2: 110_000,
      to2: 112_000,
    });
    expect(scale).toBe(1);
    expect(map(50_000)).toBe(52_000);
    const drift = syncPointMap({
      from1: 0,
      to1: 0,
      from2: 25_000,
      to2: 23_976 * (25_000 / 23_976),
    });
    expect(drift.map(25_000)).toBeCloseTo(25_000);
    const fps = syncPointMap({ from1: 0, to1: 0, from2: 1_000_000, to2: 1_042_709 });
    expect(Math.round(fps.map(500_000))).toBe(521_355);
    expect(() => syncPointMap({ from1: 5, to1: 1, from2: 5, to2: 9 })).toThrow('different times');
    expect(() => syncPointMap({ from1: 0, to1: 10, from2: 10, to2: 0 })).toThrow('backwards');
    expect(() => syncPointMap({ from1: 0, to1: 10, from2: 10, to2: 10 })).toThrow('backwards');
  });

  it('drops cues that end before zero and clamps those that start before it', () => {
    const cues = [
      { start: 0, end: 1000, text: 'a' },
      { start: 1000, end: 3000, text: 'b' },
      { start: 5000, end: 6000, text: 'c' },
    ];
    const result = mapCues(cues, offsetMap(-2000));
    expect(result.dropped).toBe(1);
    expect(result.clamped).toBe(1);
    expect(result.list).toEqual([
      { start: 0, end: 1000, text: 'b' },
      { start: 3000, end: 4000, text: 'c' },
    ]);
  });
});

describe('retimeSubtitles', () => {
  it('shifts SubRip in place and renumbers after a drop', () => {
    const result = retimeSubtitles(SRT, offsetMap(-4500));
    expect(result).toMatchObject({ format: 'srt', cues: 1, dropped: 1, clamped: 0 });
    expect(result.text).toBe('1\n00:00:01,000 --> 00:00:02,750\nTwo lines\n— second 🎬 日本語\n');
  });

  it('leaves SubRip numbering alone when no cue is removed', () => {
    const srt = '101\n00:00:01,000 --> 00:00:02,000\nA\n\n205\n00:00:03,000 --> 00:00:04,000\nB\n';
    expect(retimeSubtitles(srt, offsetMap(1000)).text).toBe(
      '101\n00:00:02,000 --> 00:00:03,000\nA\n\n205\n00:00:04,000 --> 00:00:05,000\nB\n',
    );
  });

  it('keeps WebVTT notes, settings, identifiers and markup', () => {
    const result = retimeSubtitles(VTT, offsetMap(1000));
    expect(result.text).toBe(
      VTT.replace('00:01.000 --> 00:04.000', '00:00:02.000 --> 00:00:05.000').replace(
        '00:00:05.500 --> 00:00:07.250',
        '00:00:06.500 --> 00:00:08.250',
      ),
    );
    expect(result.cues).toBe(2);
  });

  it('moves WebVTT karaoke timestamps too', () => {
    const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nOne <00:00:02.000>two\n';
    expect(retimeSubtitles(vtt, offsetMap(500)).text).toBe(
      'WEBVTT\n\n00:00:01.500 --> 00:00:03.500\nOne <00:00:02.500>two\n',
    );
  });

  it('drops a WebVTT cue with its identifier', () => {
    const vtt =
      'WEBVTT\n\nfirst\n00:00:01.000 --> 00:00:02.000\nA\n\nsecond\n00:00:05.000 --> 00:00:06.000\nB\n';
    expect(retimeSubtitles(vtt, offsetMap(-3000)).text).toBe(
      'WEBVTT\n\nsecond\n00:00:02.000 --> 00:00:03.000\nB\n',
    );
  });

  it('keeps ASS styles and comments, and moves comment lines too', () => {
    const result = retimeSubtitles(ASS, offsetMap(250));
    expect(result.cues).toBe(2);
    expect(result.text).toContain('Comment: 0,0:00:00.25,0:00:01.25,Default,,0,0,0,,a note');
    expect(result.text).toContain(
      'Dialogue: 0,0:00:01.25,0:00:04.25,Default,,0,0,0,,{\\an8\\i1}Hello,{\\i0} world\\Nline two',
    );
    expect(result.text).toContain('Style: Default,Arial,20');
  });

  it('keeps CRLF line endings and a byte order mark', () => {
    const crlf = `﻿${SRT.replace(/\n/g, '\r\n')}`;
    const result = retimeSubtitles(crlf, offsetMap(0));
    expect(result.text).toBe(crlf);
  });

  it('stretches between two sync points', () => {
    const { map } = syncPointMap({ from1: 1000, to1: 2000, from2: 5500, to2: 11_000 });
    const result = retimeSubtitles(SRT, map);
    expect(result.text).toContain('00:00:02,000 --> 00:00:08,000');
    expect(result.text).toContain('00:00:11,000 --> 00:00:14,500');
  });

  it('refuses what is not subtitles', () => {
    expect(() => retimeSubtitles('hello', offsetMap(1))).toThrow('does not look like');
    expect(() => retimeSubtitles('WEBVTT\n\nnothing', offsetMap(1))).toThrow('No cues');
  });
});
