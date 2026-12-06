import { describe, expect, it, vi } from 'vitest';
import { describeError, isAbortError } from '@/lib/errors';
import { MAX_CANVAS_SIDE } from '@/lib/files';
import {
  cleanText,
  confidenceGrade,
  countWords,
  createRecogniser,
  MAX_OCR_PIXELS,
  ocrReadout,
  recognitionError,
  recognitionSize,
  type ProgressListener,
  type Recognition,
  type RecognitionJob,
} from './logic';

describe('recognitionSize', () => {
  it('leaves images within the limits alone', () => {
    // A 12 megapixel phone photo, a long screenshot, and the largest square allowed.
    expect(recognitionSize({ width: 4032, height: 3024 })).toEqual({ width: 4032, height: 3024 });
    expect(recognitionSize({ width: 1290, height: 12000 })).toEqual({ width: 1290, height: 12000 });
    expect(recognitionSize({ width: 4096, height: 4096 })).toEqual({ width: 4096, height: 4096 });
    expect(recognitionSize({ width: 1, height: 1 })).toEqual({ width: 1, height: 1 });
  });

  it('scales larger images down to the pixel budget, keeping their proportions', () => {
    // 20000 × 20000 is the valid image the engine refused outright.
    expect(recognitionSize({ width: 20000, height: 20000 })).toEqual({ width: 4096, height: 4096 });
    // A 48 megapixel photo, either way up: both sides shrink by 4096 / √48 000 000.
    expect(recognitionSize({ width: 8000, height: 6000 })).toEqual({ width: 4729, height: 3547 });
    expect(recognitionSize({ width: 6000, height: 8000 })).toEqual({ width: 3547, height: 4729 });
    expect(recognitionSize({ width: 4097, height: 4096 })).toEqual({ width: 4096, height: 4095 });
  });

  it('also keeps every side within what a canvas can draw', () => {
    // Small in area, but too long: the side limit decides, not the pixel budget.
    expect(recognitionSize({ width: 32768, height: 512 })).toEqual({ width: 16384, height: 256 });
    expect(recognitionSize({ width: 1200, height: 40000 })).toEqual({ width: 491, height: 16384 });
    expect(recognitionSize({ width: 100000, height: 1 })).toEqual({ width: 16384, height: 1 });
  });

  it('never exceeds either limit and never enlarges', () => {
    for (const width of [1, 37, 512, 4096, 4097, 9999, 16384, 16385, 50000]) {
      for (const height of [1, 37, 512, 4096, 4097, 9999, 16384, 16385, 50000]) {
        const size = recognitionSize({ width, height });
        expect(size.width * size.height).toBeLessThanOrEqual(MAX_OCR_PIXELS);
        expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
        expect(size.width).toBeLessThanOrEqual(width);
        expect(size.height).toBeLessThanOrEqual(height);
        expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('returns a copy, not the input object', () => {
    const size = { width: 10, height: 10 };
    expect(recognitionSize(size)).not.toBe(size);
  });
});

describe('recognitionError', () => {
  it('turns the bare string the engine rejects with into a message for the person', () => {
    const error = recognitionError('Error: Error attempting to read image.');
    expect(describeError(error)).toEqual({
      message: 'This image could not be read for text recognition.',
      detail: 'Try a smaller image, or crop it closer to the text.',
      expected: true,
    });
    expect(error.cause).toBe('Error: Error attempting to read image.');
  });

  it('does the same for a real Error', () => {
    const cause = new RangeError('memory access out of bounds');
    const error = recognitionError(cause);
    expect(error.message).toBe('This image could not be read for text recognition.');
    expect(error.cause).toBe(cause);
  });
});

/** A stand-in for the engine: every read stays pending until the test settles it. */
function fakeEngine() {
  const reads: {
    image: string;
    job: RecognitionJob;
    resolve: (result: Recognition) => void;
    reject: (reason: unknown) => void;
  }[] = [];
  const read = vi.fn(
    (image: string, job: RecognitionJob) =>
      new Promise<Recognition>((resolve, reject) => {
        reads.push({ image, job, resolve, reject });
      }),
  );
  return { read, reads };
}

function started(engine: ReturnType<typeof fakeEngine>, index: number) {
  const entry = engine.reads[index];
  if (!entry) throw new Error(`Read ${index} never started.`);
  return entry;
}

const silent: ProgressListener = () => undefined;
const page: Recognition = { text: 'Invoice 20417', confidence: 93 };

describe('createRecogniser', () => {
  it('reads an image once, however often it is asked for while the read is running', async () => {
    const engine = fakeEngine();
    const recognise = createRecogniser(engine.read);

    // The option is flipped twice while the first recognition is still going.
    const first = recognise('scan.png', silent);
    const second = recognise('scan.png', silent);
    const third = recognise('scan.png', silent);
    expect(engine.read).toHaveBeenCalledTimes(1);
    expect(started(engine, 0).job.signal.aborted).toBe(false);

    started(engine, 0).resolve(page);
    expect(await Promise.all([first, second, third])).toEqual([page, page, page]);
  });

  it('keeps the result, so asking again later does not read again', async () => {
    const engine = fakeEngine();
    const recognise = createRecogniser(engine.read);

    const first = recognise('scan.png', silent);
    started(engine, 0).resolve(page);
    await first;

    expect(await recognise('scan.png', silent)).toBe(page);
    expect(engine.read).toHaveBeenCalledTimes(1);
  });

  it('aborts the running read when a different image replaces it', async () => {
    const engine = fakeEngine();
    const recognise = createRecogniser(engine.read);

    const wrong = recognise('wrong.png', silent);
    const right = recognise('right.png', silent);

    // The new image starts at once instead of queueing behind the old one.
    expect(engine.read).toHaveBeenCalledTimes(2);
    expect(started(engine, 1).image).toBe('right.png');
    expect(started(engine, 0).job.signal.aborted).toBe(true);
    expect(started(engine, 1).job.signal.aborted).toBe(false);

    // The abandoned request ends even though its read never settles.
    await expect(wrong).rejects.toSatisfy(isAbortError);

    started(engine, 1).resolve(page);
    expect(await right).toBe(page);
  });

  it('ignores an abandoned read that finishes anyway', async () => {
    const engine = fakeEngine();
    const recognise = createRecogniser(engine.read);

    const wrong = recognise('wrong.png', silent);
    const right = recognise('right.png', silent);
    started(engine, 0).resolve({ text: 'the wrong page', confidence: 99 });
    await expect(wrong).rejects.toSatisfy(isAbortError);

    started(engine, 1).resolve(page);
    expect(await right).toBe(page);
    expect(await recognise('right.png', silent)).toBe(page);
    expect(engine.read).toHaveBeenCalledTimes(2);
  });

  it('leaves a finished read alone when the next image arrives', async () => {
    const engine = fakeEngine();
    const recognise = createRecogniser(engine.read);

    const first = recognise('one.png', silent);
    started(engine, 0).resolve(page);
    await first;

    const second = recognise('two.png', silent);
    expect(started(engine, 0).job.signal.aborted).toBe(false);
    started(engine, 1).resolve({ text: 'Page two', confidence: 88 });
    expect((await second).text).toBe('Page two');

    // Only the latest image is remembered, so going back reads again.
    void recognise('one.png', silent);
    expect(engine.read).toHaveBeenCalledTimes(3);
  });

  it('sends progress to whoever asked last', () => {
    const engine = fakeEngine();
    const recognise = createRecogniser(engine.read);
    const early = vi.fn<ProgressListener>();
    const late = vi.fn<ProgressListener>();

    void recognise('scan.png', early);
    started(engine, 0).job.progress(0.25, 'Reading text');
    void recognise('scan.png', late);
    started(engine, 0).job.progress(0.5, 'Reading text');

    expect(early.mock.calls).toEqual([[0.25, 'Reading text']]);
    expect(late.mock.calls).toEqual([[0.5, 'Reading text']]);
  });

  it('keeps the progress of a replaced read away from the image that replaced it', async () => {
    const engine = fakeEngine();
    const recognise = createRecogniser(engine.read);
    const wrong = vi.fn<ProgressListener>();
    const right = vi.fn<ProgressListener>();

    const abandoned = recognise('wrong.png', wrong);
    const current = recognise('right.png', right);
    started(engine, 0).job.progress(0.9, 'Reading text');
    started(engine, 1).job.progress(0.1, 'Reading text');

    expect(wrong).not.toHaveBeenCalled();
    expect(right.mock.calls).toEqual([[0.1, 'Reading text']]);

    await expect(abandoned).rejects.toSatisfy(isAbortError);
    started(engine, 1).resolve(page);
    await current;
    // Nor does anything reach a listener once its read is over.
    started(engine, 1).job.progress(1, 'Reading text');
    expect(right).toHaveBeenCalledTimes(1);
  });

  it('keeps a replaced read quiet even while it is being aborted', async () => {
    const wrong = vi.fn<ProgressListener>();
    const right = vi.fn<ProgressListener>();
    const recognise = createRecogniser<string>((image, job) => {
      job.signal.addEventListener('abort', () => job.progress(null, `Stopping ${image}`));
      return new Promise<Recognition>(() => undefined);
    });

    const abandoned = recognise('wrong.png', wrong);
    void recognise('right.png', right);

    expect(right).not.toHaveBeenCalled();
    await expect(abandoned).rejects.toSatisfy(isAbortError);
  });

  it('reports progress made before the read first waits for anything', () => {
    const early = vi.fn<ProgressListener>();
    const recognise = createRecogniser<string>((_image, job) => {
      job.progress(null, 'Preparing image');
      return new Promise<Recognition>(() => undefined);
    });

    void recognise('scan.png', early);
    expect(early.mock.calls).toEqual([[null, 'Preparing image']]);
  });

  it('does not remember a failure, so asking again tries again', async () => {
    const engine = fakeEngine();
    const recognise = createRecogniser(engine.read);
    const failure = recognitionError('Error: Error attempting to read image.');

    const first = recognise('scan.png', silent);
    const joined = recognise('scan.png', silent);
    started(engine, 0).reject(failure);
    await expect(first).rejects.toBe(failure);
    await expect(joined).rejects.toBe(failure);

    const again = recognise('scan.png', silent);
    expect(engine.read).toHaveBeenCalledTimes(2);
    started(engine, 1).resolve(page);
    expect(await again).toBe(page);
  });

  it('rejects when the read throws before returning a promise', async () => {
    const failure = recognitionError('boom');
    const recognise = createRecogniser<string>(() => {
      throw failure;
    });
    await expect(recognise('scan.png', silent)).rejects.toBe(failure);
  });
});

describe('cleanText', () => {
  it('trims trailing space and collapses repeated spaces', () => {
    expect(cleanText('Hello   world  \nSecond line\t')).toBe('Hello world\nSecond line');
  });

  it('collapses runs of blank lines into paragraph breaks', () => {
    expect(cleanText('One\n\n\n\nTwo\n\nThree')).toBe('One\n\nTwo\n\nThree');
    expect(cleanText('\n\nOnly\n\n')).toBe('Only');
  });

  it('drops lines that are only stray marks', () => {
    expect(cleanText('Title\n|\n— — —\n.\nBody text')).toBe('Title\nBody text');
  });

  it('keeps lines with digits or non-Latin letters', () => {
    expect(cleanText('2026\n東京\n€ 12,50')).toBe('2026\n東京\n€ 12,50');
  });

  it('normalises Windows line endings', () => {
    expect(cleanText('a\r\nb\rc')).toBe('a\nb\nc');
  });

  it('joins lines within a paragraph on request', () => {
    const raw = 'The quick brown fox\njumps over the lazy\ndog.\n\nA new paragraph\nstarts here.';
    expect(cleanText(raw, { joinLines: true })).toBe(
      'The quick brown fox jumps over the lazy dog.\n\nA new paragraph starts here.',
    );
  });

  it('rejoins words hyphenated across a line break, but keeps real hyphens', () => {
    expect(cleanText('an exam-\nple of hyphen-\nation', { joinLines: true })).toBe(
      'an example of hyphenation',
    );
    expect(cleanText('pages 10-\n12 and Anglo-\nSaxon', { joinLines: true })).toBe(
      'pages 10- 12 and Anglo- Saxon',
    );
  });

  it('returns an empty string when nothing readable remains', () => {
    expect(cleanText('')).toBe('');
    expect(cleanText('  \n | \n ~~ ')).toBe('');
  });
});

describe('countWords', () => {
  it('counts words, treating contractions and hyphenated words as one', () => {
    expect(countWords("It's a well-known fact, isn't it?")).toBe(6);
    expect(countWords('Order 66 shipped')).toBe(3);
    expect(countWords('— … !')).toBe(0);
  });
});

describe('confidenceGrade', () => {
  it('grades at the documented thresholds', () => {
    expect(confidenceGrade(92).tone).toBe('ok');
    expect(confidenceGrade(85).tone).toBe('ok');
    expect(confidenceGrade(84.9).tone).toBe('warn');
    expect(confidenceGrade(60).tone).toBe('warn');
    expect(confidenceGrade(59).tone).toBe('danger');
  });
});

describe('ocrReadout', () => {
  it('summarises the result and offers the text for copying', () => {
    const readout = ocrReadout('Hello world\nfrom a scan', 91.4, { joinLines: false });
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: '5 words recognised. High confidence (91%).',
    });
    expect(readout.sections[0]).toMatchObject({ kind: 'code', text: 'Hello world\nfrom a scan' });
  });

  it('uses the singular for one word', () => {
    expect(ocrReadout('STOP', 70, { joinLines: false }).summary?.text).toMatch(
      /^1 word recognised\./,
    );
  });

  it('explains what to do when nothing was found', () => {
    const readout = ocrReadout(' \n | ', 0, { joinLines: false });
    expect(readout.summary?.text).toBe('No text was found in this image.');
    expect(readout.sections[0]?.kind).toBe('note');
  });
});
