import { describe, expect, it } from 'vitest';
import { isToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import {
  MAX_SECONDS,
  SIZES,
  barCount,
  captionTrack,
  cleanCueText,
  describePlan,
  isImageFile,
  layoutFrame,
  levelsFromRms,
  movingBars,
  outputName,
  parseCaptions,
  parseCueTime,
  planAudiogram,
  splitInputs,
  wholeBars,
  wrapText,
  type Box,
} from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

function thrown(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return isToolError(error) ? error.message : String(error);
  }
  return '';
}

describe('inputs', () => {
  it('tells the cover from the sound by type, then extension', () => {
    expect(isImageFile({ name: 'cover.jpg', type: 'image/jpeg' })).toBe(true);
    expect(isImageFile({ name: 'COVER.PNG', type: '' })).toBe(true);
    expect(isImageFile({ name: 'clip.mp3', type: '' })).toBe(false);
    expect(isImageFile({ name: 'clip.png', type: 'audio/mpeg' })).toBe(false);
  });

  it('keeps the last sound and the last image, and says when more came', () => {
    const split = splitInputs([
      { name: 'a.mp3', type: 'audio/mpeg' },
      { name: 'one.png', type: 'image/png' },
      { name: 'b.wav', type: 'audio/wav' },
    ]);
    expect(split.audio?.name).toBe('b.wav');
    expect(split.cover?.name).toBe('one.png');
    expect(split.extra).toBe(true);
    expect(splitInputs([{ name: 'x.m4a', type: '' }])).toEqual({
      audio: { name: 'x.m4a', type: '' },
      cover: null,
      extra: false,
    });
  });
});

describe('caption times', () => {
  it('reads SRT and WebVTT times', () => {
    expect(parseCueTime('00:00:01,000')).toBe(1);
    expect(parseCueTime('01:02:03,500')).toBe(3723.5);
    expect(parseCueTime('02:03.5')).toBe(123.5);
    expect(parseCueTime(' 00:00:00.040 ')).toBeCloseTo(0.04, 9);
    expect(parseCueTime('100:00:00.000')).toBe(360000);
    expect(parseCueTime('0:05')).toBe(5);
  });

  it('refuses what is not a time', () => {
    for (const bad of ['', '1', '00:61.000', '00:60:00.000', 'aa:bb', '1:2:3:4', '00:00:01.0000']) {
      expect(parseCueTime(bad), bad).toBeNull();
    }
  });
});

const SRT = `1
00:00:01,000 --> 00:00:03,500
Hello <i>there</i>,
and welcome.

2
00:00:04,000 --> 00:00:06,000 X1:10 X2:20
{\\an8}Second &amp; last
`;

const VTT = `﻿WEBVTT - an episode
Kind: captions

NOTE This is a comment
over two lines

STYLE
::cue { color: yellow }

intro
00:01.000 --> 00:02.500 align:start position:10%
<v Ana>Olá, mundo! 👋🏽</v>

00:00:00.500 --> 00:00:01.500
<c.loud>Earlier</c> line
`;

describe('parseCaptions', () => {
  it('reads SRT: numbers, tags, styling codes and entities aside', () => {
    expect(parseCaptions(SRT)).toEqual([
      { start: 1, end: 3.5, text: 'Hello there,\nand welcome.' },
      { start: 4, end: 6, text: 'Second & last' },
    ]);
  });

  it('reads WebVTT with its header, notes, styles, cue names and settings, in time order', () => {
    expect(parseCaptions(VTT)).toEqual([
      { start: 0.5, end: 1.5, text: 'Earlier line' },
      { start: 1, end: 2.5, text: 'Olá, mundo! 👋🏽' },
    ]);
  });

  it('copes with Windows and old Mac line endings', () => {
    expect(parseCaptions(SRT.replace(/\n/g, '\r\n'))).toHaveLength(2);
    expect(parseCaptions(SRT.replace(/\n/g, '\r'))).toHaveLength(2);
  });

  it('gives no cues for empty text, and skips cues with no words', () => {
    expect(parseCaptions('')).toEqual([]);
    expect(parseCaptions('  \n\n ')).toEqual([]);
    expect(
      parseCaptions(
        '1\n00:00:01,000 --> 00:00:02,000\n<b></b>\n\n2\n00:00:03,000 --> 00:00:04,000\nyes',
      ),
    ).toEqual([{ start: 3, end: 4, text: 'yes' }]);
  });

  it('names the line it cannot read', () => {
    expect(thrown(() => parseCaptions('1\n00:00:01 --> soon\nHi'))).toBe(
      'Timed captions, line 2: “00:00:01 --> soon” is not a time range such as 00:00:01,000 --> 00:00:04,000.',
    );
    expect(thrown(() => parseCaptions('\n\n1\n00:00:05,000 --> 00:00:04,000\nHi'))).toBe(
      'Timed captions, line 4: the caption ends before it starts.',
    );
    expect(thrown(() => parseCaptions('1\n00:00:01,000 --> 00:00:02,000\nHi\n\nstray words'))).toBe(
      'Timed captions, line 5: this caption has no time range above its text.',
    );
    expect(thrown(() => parseCaptions('WEBVTT\n\nNOTE only a note'))).toBe(
      'No captions were found in the timed captions: each needs a time range and some text.',
    );
  });

  it('reads a long file quickly and keeps hostile text as text', () => {
    const many = Array.from(
      { length: 5000 },
      (_, i) =>
        `${i + 1}\n00:${String(Math.floor(i / 60) % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')},000 --> 00:${String(Math.floor(i / 60) % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')},900\n__proto__ <script>alert(1)</script> line ${i}`,
    ).join('\n\n');
    const started = performance.now();
    const cues = parseCaptions(many);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(cues).toHaveLength(5000);
    expect(cues[0]?.text).toBe('__proto__ alert(1) line 0');
    expect(cleanCueText(['a &#128512; b &#0; &bogus;'])).toBe('a 😀 b &#0; &bogus;');
  });
});

describe('captionTrack', () => {
  const cues = parseCaptions(
    '00:00:01.000 --> 00:00:03.000\nfirst\n\n00:00:02.000 --> 00:00:04.000\nsecond\n\n00:00:10.000 --> 00:00:11.000\nlast',
  );
  const at = captionTrack(cues);

  it('shows each caption over its range, overlaps together, nothing between', () => {
    expect(at(0.5)).toBeNull();
    expect(at(1)).toBe('first');
    expect(at(2.5)).toBe('first\nsecond');
    expect(at(3)).toBe('second');
    expect(at(5)).toBeNull();
    expect(at(10.999)).toBe('last');
    expect(at(11)).toBeNull();
  });

  it('works with no cues', () => {
    expect(captionTrack([])(3)).toBeNull();
  });
});

/** Every character 10 wide: easy to reason about. */
const measure = (text: string) => Array.from(text).length * 10;

describe('wrapText', () => {
  it('breaks at spaces to fit', () => {
    expect(wrapText('the quick brown fox jumps', 100, measure, 5)).toEqual([
      'the quick',
      'brown fox',
      'jumps',
    ]);
  });

  it('keeps line breaks and drops extra spaces', () => {
    expect(wrapText('one  two\nthree', 200, measure, 5)).toEqual(['one two', 'three']);
  });

  it('breaks a word too long for a line between characters as seen, not inside an emoji', () => {
    const lines = wrapText(
      '👩‍👩‍👧‍👦👩‍👩‍👧‍👦👩‍👩‍👧‍👦',
      75,
      (t) => Array.from(new Intl.Segmenter().segment(t)).length * 30,
      5,
    );
    expect(lines).toEqual(['👩‍👩‍👧‍👦👩‍👩‍👧‍👦', '👩‍👩‍👧‍👦']);
    expect(wrapText('abcdefghijkl', 50, measure, 5)).toEqual(['abcde', 'fghij', 'kl']);
  });

  it('ends text that does not fit in an ellipsis that fits', () => {
    const lines = wrapText('one two three four five six', 90, measure, 2);
    expect(lines).toEqual(['one two', 'three…']);
    expect(wrapText('abcdefghij klm', 50, measure, 2)).toEqual(['abcde', 'fghi…']);
    expect(measure(lines[1] as string)).toBeLessThanOrEqual(90);
    expect(wrapText('anything', 90, measure, 0)).toEqual([]);
    expect(wrapText('', 90, measure, 2)).toEqual([]);
  });
});

const inside = (box: Box, width: number, height: number) =>
  box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height;
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('layoutFrame', () => {
  it('keeps every block inside the frame, apart, for every size and choice', () => {
    for (const { width, height } of Object.values(SIZES)) {
      for (const cover of [true, false]) {
        for (const time of [true, false]) {
          const layout = layoutFrame(width, height, { cover, time });
          const boxes: Box[] = [layout.title, layout.caption, layout.subtitle, layout.wave];
          if (layout.time) boxes.push(layout.time);
          if (layout.cover) boxes.push(layout.cover);
          expect(Boolean(layout.cover)).toBe(cover);
          expect(Boolean(layout.time)).toBe(time);
          for (const box of boxes)
            expect(inside(box, width, height), JSON.stringify(box)).toBe(true);
          for (let i = 0; i < boxes.length; i += 1) {
            for (let j = i + 1; j < boxes.length; j += 1) {
              const label = `${width}x${height} ${JSON.stringify(boxes[i])} ${JSON.stringify(boxes[j])}`;
              expect(overlap(boxes[i] as Box, boxes[j] as Box), label).toBe(false);
            }
          }
        }
      }
    }
  });

  it('puts the cover beside the text in landscape and above it otherwise', () => {
    const wide = layoutFrame(1920, 1080, { cover: true, time: true });
    expect(wide.align).toBe('left');
    expect(wide.cover?.x).toBeLessThan(wide.title.x);
    const square = layoutFrame(1080, 1080, { cover: true, time: true });
    expect(square.align).toBe('center');
    expect((square.cover?.y ?? 0) + (square.cover?.height ?? 0)).toBeLessThan(square.title.y);
    expect(square.cover?.width).toBe(square.cover?.height);
  });
});

describe('waveform', () => {
  it('scales loudness to the loudest stretch, silence to zero', () => {
    expect(Array.from(levelsFromRms(Float32Array.from([0, 0.25, 0.5])))).toEqual([0, 0.5, 1]);
    expect(Array.from(levelsFromRms(new Float32Array(3)))).toEqual([0, 0, 0]);
  });

  it('gives whole-clip bars as the loudest level in each share', () => {
    const levels = Float32Array.from([0.1, 0.9, 0.2, 0.3, 0.4, 0.5]);
    expect(Array.from(wholeBars(levels, 3))).toEqual([0.9, 0.3, 0.5].map(Math.fround));
    expect(Array.from(wholeBars(levels, 12)).length).toBe(12);
    expect(Array.from(wholeBars(new Float32Array(0), 4))).toEqual([0, 0, 0, 0]);
  });

  it('centres the moving window on the moment heard, empty past either end', () => {
    // Ten levels a second for ten seconds: level i is i / 100.
    const levels = Float32Array.from({ length: 100 }, (_, i) => i / 100);
    const atStart = movingBars(levels, 10, 0, 6, 6);
    expect(Array.from(atStart.slice(0, 3))).toEqual([0, 0, 0]);
    expect(atStart[3]).toBeCloseTo(0.09, 5);
    const middle = movingBars(levels, 10, 5, 6, 6);
    expect(middle[0]).toBeCloseTo(0.29, 5);
    expect(middle[5]).toBeCloseTo(0.79, 5);
    const end = movingBars(levels, 10, 10, 6, 6);
    expect(Array.from(end.slice(3))).toEqual([0, 0, 0]);
  });

  it('fits a sensible number of bars', () => {
    expect(barCount(950, 1080)).toBe(55);
    expect(barCount(10, 1080)).toBe(16);
    expect(barCount(100_000, 1080)).toBe(240);
  });
});

describe('planAudiogram', () => {
  it('works out length, frames and the largest likely size', () => {
    const plan = planAudiogram(12.5, { ...base, frameRate: '24', size: 'landscape-720' });
    expect(plan).toMatchObject({
      width: 1280,
      height: 720,
      frameRate: 24,
      seconds: 12.5,
      frames: 300,
    });
    expect(plan.estimatedBytes).toBeGreaterThan(0);
    expect(SIZES['square-1080']).toEqual({ width: 1080, height: 1080 });
  });

  it('refuses a clip over five minutes, and no clip, in words', () => {
    expect(planAudiogram(MAX_SECONDS, base).seconds).toBe(300);
    expect(thrown(() => planAudiogram(301, base))).toBe(
      'This clip is longer than 5 minutes, the most this tool takes: trim it first.',
    );
    expect(thrown(() => planAudiogram(0, base))).toBe(
      'Add an audio clip: the video is made from its sound.',
    );
  });

  it('describes the plan, with the caption count when there are any', () => {
    const plan = planAudiogram(61, base);
    const stats = (cues: number) => {
      const section = describePlan(plan, cues).sections?.[0];
      return section?.kind === 'stats' ? section.stats.map((stat) => stat.value) : [];
    };
    expect(stats(0)).toEqual(['1:01', '1,830', expect.stringMatching(/MB$/)]);
    expect(stats(4)).toEqual(['1:01', '1,830', '4', expect.stringMatching(/MB$/)]);
  });

  it('names the file by its container', () => {
    expect(outputName('webm')).toBe('audiogram.webm');
  });
});
