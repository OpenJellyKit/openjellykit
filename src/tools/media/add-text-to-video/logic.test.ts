import {
  planJob,
  rotationMatrix,
  NO_CAPABILITIES,
  type Capabilities,
  type SourceFacts,
} from '@/engines/video-transcode';
import { graphemes, type Measure } from '@/engines/image-text-layer';
import { ToolError } from '@/lib/errors';
import type { ReadoutSection } from '@/lib/readout';
import { describe, expect, it } from 'vitest';
import {
  alignFor,
  captionTimes,
  checkLength,
  describePlan,
  frameOf,
  layoutCaption,
  layoutCaptions,
  MAX_CAPTIONS,
  MAX_SECONDS,
  onShow,
  outputName,
  planningRequest,
  progressLabel,
  requestFor,
  textDirection,
  type Caption,
} from './logic';
import { s } from './strings';

/** Every character is half as wide as the text is tall. */
const measure: Measure = (text, fontSize) => graphemes(text).length * fontSize * 0.5;

const caption = (over: Partial<Caption> = {}): Caption => ({
  text: 'Hello',
  start: '0:00',
  end: '',
  position: 'bottom',
  moveRight: 0,
  moveDown: 0,
  size: 10,
  font: 'sans',
  bold: true,
  color: '#ffffff',
  backing: 'box',
  backColor: '#000000',
  boxOpacity: 75,
  ...over,
});

const FRAME = { width: 1280, height: 720 };

const CHROMIUM: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: { avc: { codec: 'avc1.640028', hardware: false } },
  encodeAudio: { aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 } },
};

function facts(video: object = {}): SourceFacts {
  return {
    container: 'mp4',
    demuxed: true,
    notDemuxed: null,
    duration: 20,
    size: 20_000_000,
    video: {
      codec: 'avc1.640028',
      family: 'avc',
      width: 1280,
      height: 720,
      rotation: 0,
      mirrored: false,
      matrix: rotationMatrix(0),
      frameRate: 30,
      bitRate: 4_000_000,
      frameCount: 600,
      keyframes: [0, 2],
      colorSpace: null,
      ...video,
    },
    audio: { codec: 'mp4a.40.2', family: 'aac', sampleRate: 48000, channels: 2, bitRate: 128_000 },
  };
}

function thrown(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error('nothing was thrown');
}

describe('layoutCaption', () => {
  it('sizes the text from the picture’s height and centres a bottom caption in the margin', () => {
    // 10% of 720 = 72 px; "Hello" is 5 × 36 = 180 px wide; a box pads 22 px all round.
    const l = layoutCaption(caption(), 0, { start: 0, end: 5 }, FRAME, measure);
    expect(l).toMatchObject({ fontSize: 72, pad: 22, outline: 0, lines: ['Hello'] });
    expect([l.width, l.height]).toEqual([180 + 44, 90 + 44]);
    const margin = Math.round(720 * 0.04);
    expect(l.x).toBe(Math.round((1280 - 224) / 2));
    expect(l.y).toBe(720 - margin - 134);
    expect(l.align).toBe('center');
  });

  it('puts each of the nine positions at its corner, edge or centre', () => {
    const margin = Math.round(720 * 0.04);
    const at = (position: Caption['position']) => {
      const l = layoutCaption(caption({ position }), 0, { start: 0, end: 1 }, FRAME, measure);
      return [l.x, l.y, l.align];
    };
    expect(at('top-left')).toEqual([margin, margin, 'left']);
    expect(at('top-right')).toEqual([1280 - margin - 224, margin, 'right']);
    expect(at('center')).toEqual([
      Math.round((1280 - 224) / 2),
      Math.round((720 - 134) / 2),
      'center',
    ]);
    expect(at('left')[1]).toBe(Math.round((720 - 134) / 2));
  });

  it('moves by percent of the width and height, either way', () => {
    const base = layoutCaption(caption(), 0, { start: 0, end: 1 }, FRAME, measure);
    const moved = layoutCaption(
      caption({ moveRight: 10, moveDown: -25 }),
      0,
      { start: 0, end: 1 },
      FRAME,
      measure,
    );
    expect(moved.x - base.x).toBe(128);
    expect(moved.y - base.y).toBe(-180);
  });

  it('keeps line breaks and wraps a long line to the picture', () => {
    const l = layoutCaption(
      caption({ text: 'One\nTwo three four five six seven eight nine ten eleven' }),
      0,
      { start: 0, end: 1 },
      FRAME,
      measure,
    );
    expect(l.lines[0]).toBe('One');
    expect(l.lines.length).toBeGreaterThan(2);
    expect(l.width).toBeLessThanOrEqual(1280);
  });

  it('an outline leaves room for itself and draws no box', () => {
    const l = layoutCaption(
      caption({ backing: 'outline' }),
      0,
      { start: 0, end: 1 },
      FRAME,
      measure,
    );
    expect(l.outline).toBe(6);
    expect(l.pad).toBeGreaterThanOrEqual(l.outline);
  });

  it('keeps emoji whole and reads right-to-left text as such', () => {
    const l = layoutCaption(caption({ text: 'שלום 👋🏽' }), 0, { start: 0, end: 1 }, FRAME, measure);
    expect(l.direction).toBe('rtl');
    expect(l.lines).toEqual(['שלום 👋🏽']);
    expect(l.width).toBe(6 * 36 + 44);
  });
});

describe('textDirection and alignFor', () => {
  it('follows the first letter', () => {
    expect(textDirection('Hello')).toBe('ltr');
    expect(textDirection('مرحبا بالعالم')).toBe('rtl');
    expect(textDirection('  "123" שלום')).toBe('rtl');
    expect(textDirection('123 Hello שלום')).toBe('ltr');
    expect(textDirection('日本語')).toBe('ltr');
    expect(textDirection('🎉')).toBe('ltr');
  });

  it('aligns with the anchored side', () => {
    expect(alignFor('bottom-left')).toBe('left');
    expect(alignFor('top')).toBe('center');
    expect(alignFor('right')).toBe('right');
  });
});

describe('times', () => {
  it('reads the times people type, a blank end being the end of the video', () => {
    expect(captionTimes(caption({ start: '1.5', end: '0:04' }), 1, 20)).toEqual({
      start: 1.5,
      end: 4,
    });
    expect(captionTimes(caption({ start: '0:03' }), 1, 20)).toEqual({ start: 3, end: 20 });
    expect(captionTimes(caption({ end: '99' }), 1, 20)).toEqual({ start: 0, end: 20 });
  });

  it('names the caption whose times cannot be used', () => {
    expect(thrown(() => captionTimes(caption({ start: '25' }), 2, 20)).message).toBe(
      s.startPastEnd(2, '0:20'),
    );
    expect(thrown(() => captionTimes(caption({ start: '5', end: '4' }), 3, 20)).message).toBe(
      s.emptyRange(3),
    );
    expect(() => captionTimes(caption({ start: 'later' }), 1, 20)).toThrow(ToolError);
  });

  it('shows a caption from its start until just before its end', () => {
    const layouts = layoutCaptions(
      [caption({ start: '1', end: '3' }), caption({ start: '2', end: '' })],
      FRAME,
      10,
      () => measure,
    );
    expect(onShow(layouts, 0.5)).toEqual([]);
    expect(onShow(layouts, 1).map((l) => l.index)).toEqual([0]);
    expect(onShow(layouts, 2.5).map((l) => l.index)).toEqual([0, 1]);
    expect(onShow(layouts, 3).map((l) => l.index)).toEqual([1]);
  });
});

describe('layoutCaptions and the limits', () => {
  it('skips captions without text but names the others by their place in the list', () => {
    expect(
      thrown(() => layoutCaptions([caption({ text: '  ' })], FRAME, 10, () => measure)).message,
    ).toBe(s.noText);
    const error = thrown(() =>
      layoutCaptions(
        [caption({ text: '' }), caption({ start: '5', end: '2' })],
        FRAME,
        10,
        () => measure,
      ),
    );
    expect(error.message).toBe(s.emptyRange(2));
    const layouts = layoutCaptions([caption({ text: '' }), caption()], FRAME, 10, () => measure);
    expect(layouts.map((l) => l.index)).toEqual([1]);
  });

  it('refuses more captions than the most, and a video longer than the most', () => {
    const many = Array.from({ length: MAX_CAPTIONS + 1 }, () => caption());
    expect(thrown(() => layoutCaptions(many, FRAME, 10, () => measure)).message).toBe(
      s.tooManyCaptions(MAX_CAPTIONS),
    );
    expect(layoutCaptions(many.slice(1), FRAME, 10, () => measure)).toHaveLength(MAX_CAPTIONS);
    expect(() => checkLength(MAX_SECONDS)).not.toThrow();
    expect(() => checkLength(null)).not.toThrow();
    expect(thrown(() => checkLength(MAX_SECONDS + 1)).message).toBe(s.tooLong(30));
  });
});

describe('planning', () => {
  it('learns the picture size from a stand-in, then asks for the real captions', () => {
    const plan = planJob(facts(), planningRequest(), CHROMIUM);
    expect(frameOf(plan)).toEqual({ width: 1280, height: 720 });
    expect(plan.audio.mode).toBe('copy');
    expect(progressLabel(plan)).toBe(s.reencoding);
    const layouts = layoutCaptions(
      [caption({ start: '1', end: '2' })],
      frameOf(plan)!,
      20,
      () => measure,
    );
    const image = {} as ImageBitmap;
    const request = requestFor(layouts, [image]);
    expect(request.overlays).toEqual([
      { start: 1, end: 2, x: layouts[0]!.x, y: layouts[0]!.y, width: 224, height: 134, image },
    ]);
    const real = planJob(facts(), request, CHROMIUM);
    expect(frameOf(real)).toEqual(frameOf(plan));
    expect(real.video.mode === 'encode' && real.video.overlays).toEqual(request.overlays);
  });

  it('draws a turned phone video upright, on its upright size', () => {
    const plan = planJob(
      facts({ width: 1920, height: 1080, rotation: 90 }),
      planningRequest(),
      CHROMIUM,
    );
    expect(frameOf(plan)).toEqual({ width: 1080, height: 1920 });
  });

  it('needs WebCodecs, and says so', () => {
    expect(thrown(() => planJob(facts(), planningRequest(), NO_CAPABILITIES)).message).toBe(
      'This browser cannot re-encode video.',
    );
  });

  it('says what happens to the picture, the sound and the fonts', () => {
    const plan = planJob(facts(), planningRequest(), CHROMIUM);
    const readout = describePlan(plan, 2);
    const notes = readout.sections.flatMap((x: ReadoutSection) =>
      x.kind === 'note' ? [x.text] : [],
    );
    expect(notes).toEqual([s.reencoded, s.soundCopied, s.fonts]);
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((x) => x.value)).toEqual([
      '0:20',
      '2',
      expect.any(String),
    ]);
  });

  it('names the saved file', () => {
    expect(outputName('trip.MOV', 'mp4')).toBe('trip-captioned.mp4');
  });
});

describe('review probes', () => {
  it('counts the frames a caption is on by hand: 1 s to 3 s at 25 fps is frames 25 to 74', () => {
    const layouts = layoutCaptions([caption({ start: '1', end: '3' })], FRAME, 10, () => measure);
    const on = Array.from({ length: 250 }, (_, k) => k).filter(
      (k) => onShow(layouts, k / 25).length > 0,
    );
    expect(on[0]).toBe(25);
    expect(on.at(-1)).toBe(74);
    expect(on).toHaveLength(50);
    // Times that are not whole frames: 0.12 s is frame 3 at 25 fps, and is included.
    const odd = layoutCaptions([caption({ start: '0.12', end: '0.2' })], FRAME, 10, () => measure);
    expect(
      Array.from({ length: 10 }, (_, k) => k).filter((k) => onShow(odd, k * 0.04).length > 0),
    ).toEqual([3, 4]);
  });

  it('keeps markup as text: nothing in a caption is read as HTML', () => {
    const text = '<img src=x onerror=alert(1)> &amp; "quotes"';
    const l = layoutCaption(caption({ text }), 0, { start: 0, end: 1 }, FRAME, measure);
    expect(l.lines.join(' ')).toBe(text);
  });

  it('wraps a 500-character line with no spaces inside the picture', () => {
    const l = layoutCaption(
      caption({ text: 'W'.repeat(500), size: 3 }),
      0,
      { start: 0, end: 1 },
      FRAME,
      measure,
    );
    expect(l.width).toBeLessThanOrEqual(FRAME.width);
    expect(l.lines.join('')).toBe('W'.repeat(500));
    expect(l.height).toBeLessThanOrEqual(FRAME.height);
  });

  it('refuses a caption taller than the picture, naming it, instead of drawing a giant image', () => {
    const tall = caption({ text: 'word '.repeat(100), size: 30 });
    const error = thrown(() => layoutCaptions([caption(), tall], FRAME, 10, () => measure));
    expect(error.message).toBe(s.tooTall(2));
  });
});
