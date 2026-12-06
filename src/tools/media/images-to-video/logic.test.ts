import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { isToolError } from '@/lib/errors';
import {
  MAX_IMAGES,
  MAX_MUSIC_SECONDS,
  MAX_SECONDS,
  checkMusicLength,
  SIZES,
  describePlan,
  isAudioFile,
  layersAt,
  moveItem,
  neededAt,
  outputName,
  placeImage,
  planSlideshow,
  sortByName,
  splitInputs,
  transitionLength,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);
const opts = (over: Partial<Options> = {}): Options => ({ ...base, ...over });

function thrown(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return isToolError(error) ? error.message : String(error);
  }
  return '';
}

describe('inputs', () => {
  it('tells music from pictures by type, then by extension', () => {
    expect(isAudioFile({ name: 'song.mp3', type: 'audio/mpeg' })).toBe(true);
    expect(isAudioFile({ name: 'Track 01.FLAC', type: '' })).toBe(true);
    expect(isAudioFile({ name: 'voice.m4a', type: 'application/octet-stream' })).toBe(true);
    expect(isAudioFile({ name: 'photo.jpg', type: 'image/jpeg' })).toBe(false);
    expect(isAudioFile({ name: 'weird.mp3', type: 'image/png' })).toBe(false);
    expect(isAudioFile({ name: 'IMG_0001.HEIC', type: '' })).toBe(false);
  });

  it('keeps pictures in the order given and one music file, the last', () => {
    const files = [
      { name: 'b.jpg', type: 'image/jpeg' },
      { name: 'one.mp3', type: 'audio/mpeg' },
      { name: 'a.png', type: 'image/png' },
      { name: 'two.wav', type: 'audio/wav' },
    ];
    const split = splitInputs(files);
    expect(split.images.map((f) => f.name)).toEqual(['b.jpg', 'a.png']);
    expect(split.music?.name).toBe('two.wav');
    expect(split.extraMusic).toBe(true);
    expect(splitInputs([])).toEqual({ images: [], music: null, extraMusic: false });
  });

  it('sorts names as people read numbers, accents and case aside, stably', () => {
    const names = ['photo 10.jpg', 'Photo 2.jpg', 'photo 1.jpg', 'été.jpg', 'Ete.png', 'zebra.jpg'];
    const sorted = sortByName(
      names.map((name, id) => ({ name, id })),
      (item) => item.name,
    );
    expect(sorted.map((item) => item.name)).toEqual([
      'été.jpg',
      'Ete.png',
      'photo 1.jpg',
      'Photo 2.jpg',
      'photo 10.jpg',
      'zebra.jpg',
    ]);
    const same = sortByName(
      [
        { name: 'x', id: 1 },
        { name: 'X', id: 2 },
      ],
      (item) => item.name,
    );
    expect(same.map((item) => item.id)).toEqual([1, 2]);
  });

  it('moves an item, clamped to the list, leaving the input alone', () => {
    const list = ['a', 'b', 'c', 'd'];
    expect(moveItem(list, 0, 1)).toEqual(['b', 'a', 'c', 'd']);
    expect(moveItem(list, 3, 2)).toEqual(['a', 'b', 'd', 'c']);
    expect(moveItem(list, 1, -5)).toEqual(['b', 'a', 'c', 'd']);
    expect(moveItem(list, 1, 99)).toEqual(['a', 'c', 'd', 'b']);
    expect(moveItem(list, 7, 0)).toEqual(list);
    expect(list).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('transitions', () => {
  const fade = opts({ seconds: 3, transition: 'fade', transitionSeconds: 1 });

  it('caps the transition at half an image’s time, and has none for a cut', () => {
    expect(transitionLength(fade)).toBe(1);
    expect(transitionLength(opts({ seconds: 1, transition: 'fade', transitionSeconds: 3 }))).toBe(
      0.5,
    );
    expect(transitionLength(opts({ transition: 'none', transitionSeconds: 2 }))).toBe(0);
  });

  it('shows one picture until its transition starts, then blends in the next', () => {
    expect(layersAt(0, 3, fade, 100)).toEqual([{ index: 0, alpha: 1, x: 0 }]);
    expect(layersAt(2, 3, fade, 100)).toEqual([{ index: 0, alpha: 1, x: 0 }]);
    expect(layersAt(2.5, 3, fade, 100)).toEqual([
      { index: 0, alpha: 1, x: 0 },
      { index: 1, alpha: 0.5, x: 0 },
    ]);
    expect(layersAt(3, 3, fade, 100)).toEqual([{ index: 1, alpha: 1, x: 0 }]);
    // The last picture has nothing to change into and holds to the end.
    expect(layersAt(8.9, 3, fade, 100)).toEqual([{ index: 2, alpha: 1, x: 0 }]);
    expect(layersAt(50, 3, fade, 100)).toEqual([{ index: 2, alpha: 1, x: 0 }]);
  });

  it('fades through the background: out, then in', () => {
    const dip = { ...fade, transition: 'dip' as const };
    expect(layersAt(2.25, 2, dip, 100)).toEqual([{ index: 0, alpha: 0.5, x: 0 }]);
    expect(layersAt(2.75, 2, dip, 100)).toEqual([{ index: 1, alpha: 0.5, x: 0 }]);
  });

  it('slides the next picture in from the right, eased', () => {
    const slide = { ...fade, transition: 'slide' as const };
    expect(layersAt(2.5, 2, slide, 1000)).toEqual([
      { index: 0, alpha: 1, x: -500 },
      { index: 1, alpha: 1, x: 500 },
    ]);
    const early = layersAt(2.1, 2, slide, 1000);
    expect(early[0]?.x).toBe(-28);
    expect(early[1]?.x).toBe(972);
  });

  it('cuts with no transition at all', () => {
    const cut = opts({ seconds: 2, transition: 'none' });
    expect(layersAt(1.99, 2, cut, 100)).toEqual([{ index: 0, alpha: 1, x: 0 }]);
    expect(layersAt(2, 2, cut, 100)).toEqual([{ index: 1, alpha: 1, x: 0 }]);
  });

  it('lands each frame of a 30 fps slideshow on the right picture, without float slips', () => {
    const cut = opts({ seconds: 0.5, transition: 'none' });
    for (let frame = 0; frame < 90; frame += 1) {
      const [layer] = layersAt(frame / 30, 6, cut, 100);
      expect(layer?.index).toBe(Math.floor(frame / 15));
    }
  });

  it('names the pictures a frame needs, and the next to have ready', () => {
    expect(neededAt(0, 3, fade)).toEqual([0, 1]);
    expect(neededAt(2.5, 3, fade)).toEqual([0, 1]);
    expect(neededAt(7, 3, fade)).toEqual([2]);
    expect(neededAt(0, 1, fade)).toEqual([0]);
    expect(layersAt(0, 0, fade, 100)).toEqual([]);
  });
});

describe('placeImage', () => {
  it('shows the whole picture, centred, as large as fits', () => {
    expect(placeImage(400, 300, 1920, 1080, 'contain')).toEqual({
      sx: 0,
      sy: 0,
      sw: 400,
      sh: 300,
      dx: 240,
      dy: 0,
      dw: 1440,
      dh: 1080,
    });
    // A portrait photo (as turned by its EXIF orientation) in a landscape frame.
    expect(placeImage(3000, 4000, 1280, 720, 'contain')).toMatchObject({
      dx: 370,
      dw: 540,
      dh: 720,
    });
  });

  it('fills the frame, keeping the middle of the picture', () => {
    expect(placeImage(400, 300, 1080, 1080, 'cover')).toEqual({
      sx: 50,
      sy: 0,
      sw: 300,
      sh: 300,
      dx: 0,
      dy: 0,
      dw: 1080,
      dh: 1080,
    });
    expect(placeImage(1080, 1920, 1920, 1080, 'cover')).toMatchObject({ sx: 0, sw: 1080 });
  });

  it('places nothing for an empty picture', () => {
    expect(placeImage(0, 10, 100, 100, 'contain').dw).toBe(0);
  });
});

describe('planSlideshow', () => {
  it('works out length, frames and the largest likely size', () => {
    const plan = planSlideshow(
      4,
      opts({ seconds: 2.5, size: 'landscape-720', frameRate: '25' }),
      false,
    );
    expect(plan).toMatchObject({
      width: 1280,
      height: 720,
      frameRate: 25,
      seconds: 10,
      frames: 250,
    });
    expect(plan.estimatedBytes).toBe(
      Math.ceil(((10 * Math.round(1280 * 720 * 25 * 0.08)) / 8) * 1.02 + 4096),
    );
    const withMusic = planSlideshow(
      4,
      opts({ seconds: 2.5, size: 'landscape-720', frameRate: '25' }),
      true,
    );
    // 192 kb/s of sound for 10 s, with the 2% for the container, give or take rounding.
    expect(Math.abs(withMusic.estimatedBytes - plan.estimatedBytes - 244_800)).toBeLessThanOrEqual(
      1,
    );
  });

  it('offers the four output sizes', () => {
    expect(SIZES['portrait-1080']).toEqual({ width: 1080, height: 1920 });
    expect(SIZES['square-1080']).toEqual({ width: 1080, height: 1080 });
    expect(SIZES['landscape-1080']).toEqual({ width: 1920, height: 1080 });
  });

  it('refuses no images, too many and too long, in words', () => {
    expect(thrown(() => planSlideshow(0, base, true))).toBe(
      'Add at least one image: music alone does not make a slideshow.',
    );
    expect(thrown(() => planSlideshow(MAX_IMAGES + 1, opts({ seconds: 0.5 }), false))).toBe(
      'A slideshow can have at most 200 images here.',
    );
    expect(thrown(() => planSlideshow(21, opts({ seconds: 30 }), false))).toBe(
      'A slideshow can be at most 10 minutes long here: use fewer images or fewer seconds each.',
    );
    expect(planSlideshow(20, opts({ seconds: 30 }), false).seconds).toBe(MAX_SECONDS);
  });

  it('refuses music too long to decode on a phone, before decoding where its length is known', () => {
    expect(MAX_MUSIC_SECONDS).toBe(15 * 60);
    expect(thrown(() => checkMusicLength(15 * 60 + 1))).toBe(
      'This music is longer than 15 minutes, the most this tool takes: trim it first.',
    );
    expect(thrown(() => checkMusicLength(3 * 60 * 60))).not.toBe('');
    expect(thrown(() => checkMusicLength(15 * 60))).toBe('');
    expect(thrown(() => checkMusicLength(0.1))).toBe('');
    // A length the browser does not report is checked after decoding instead.
    expect(thrown(() => checkMusicLength(undefined))).toBe('');
  });

  it('describes the plan for the page', () => {
    const readout = describePlan(planSlideshow(3, opts({ seconds: 2 }), false));
    const stats = readout.sections?.[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '0:06',
      '180',
      expect.stringMatching(/MB$/),
    ]);
  });

  it('names the file by its container', () => {
    expect(outputName('mp4')).toBe('slideshow.mp4');
    expect(outputName('webm')).toBe('slideshow.webm');
  });
});

describe('real-time words', () => {
  it('stay true where the picture encodes in one format and the music in the other', () => {
    // decideOutput gives `missing: 'sound'` both with no sound encoder and with H.264 + Opus only.
    expect(s.realTimeForSound(12)).toBe(
      'This browser cannot encode the picture and the music together in either format, so the video is recorded as it plays, with the music: it takes 0:12.',
    );
  });
});
