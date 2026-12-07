import { abortError, ToolError } from '@/lib/errors';
import { MAX_CANVAS_SIDE } from '@/lib/files';
import type { Readout, Tone } from '@/lib/readout';
import { s } from './strings';

export type OcrOptions = { joinLines: boolean };
export type Size = { width: number; height: number };
export type Recognition = { text: string; confidence: number };
export type ProgressListener = (fraction: number | null, label: string) => void;

/**
 * The most pixels handed to the engine: 4096 × 4096, about 16.8 megapixels.
 * A 12 megapixel phone photo passes untouched. Much beyond this, recognition
 * mostly gets slower and hungrier for memory, and the engine refuses very
 * large images outright.
 */
export const MAX_OCR_PIXELS = 4096 * 4096;

/**
 * The size to draw an image at before it is recognised. Scales it down, in
 * proportion, until it fits the pixel budget and no side is longer than a
 * canvas can be. Limiting the area, not the longest side, keeps tall
 * screenshots legible. Never enlarges.
 */
export function recognitionSize(size: Size): Size {
  const factor = Math.min(
    1,
    Math.sqrt(MAX_OCR_PIXELS / (size.width * size.height)),
    MAX_CANVAS_SIDE / Math.max(size.width, size.height),
  );
  if (factor >= 1) return { width: size.width, height: size.height };
  // Rounding down keeps the result inside both limits.
  return {
    width: Math.max(1, Math.floor(size.width * factor)),
    height: Math.max(1, Math.floor(size.height * factor)),
  };
}

/**
 * The engine reports its failures as bare strings, which would be shown as a
 * bug in this site. This is the same failure, written for the person.
 */
export function recognitionError(cause: unknown): ToolError {
  return new ToolError(s.couldNotRecognise, {
    detail: s.tryASmallerImage,
    cause,
  });
}

export type RecognitionJob = {
  /** Fires if a different image is asked for while this one is still being read. */
  signal: AbortSignal;
  /** Reaches whoever asked for this image most recently, and nobody once it is replaced. */
  progress: ProgressListener;
};

/**
 * Wraps a slow `read` so that each image is read once.
 *
 * Asking for the image that is being read, or was read last, returns that same
 * result instead of starting again. Asking for a different image aborts a read
 * still in flight, so the new image does not wait behind work nobody wants,
 * and the abandoned request rejects with an AbortError even if `read` never
 * settles. A failed read is not remembered: asking again tries again.
 */
export function createRecogniser<Image>(
  read: (image: Image, job: RecognitionJob) => Promise<Recognition>,
): (image: Image, onProgress: ProgressListener) => Promise<Recognition> {
  let latest: { image: Image; result: Promise<Recognition> } | null = null;
  let running: AbortController | null = null;
  let listener: ProgressListener = () => undefined;

  return (image, onProgress) => {
    if (latest?.image === image) {
      listener = onProgress;
      return latest.result;
    }
    // Aborted before the listener changes hands, so that nothing the old read
    // says on its way out reaches whoever asked for the new image.
    running?.abort();
    listener = onProgress;

    const controller = new AbortController();
    running = controller;
    const result = new Promise<Recognition>((resolve, reject) => {
      controller.signal.addEventListener('abort', () => reject(abortError()), { once: true });
      read(image, {
        signal: controller.signal,
        progress: (fraction, label) => {
          if (running === controller) listener(fraction, label);
        },
      }).then(resolve, reject);
    });

    const entry = { image, result };
    latest = entry;
    const finished = () => {
      if (running === controller) running = null;
    };
    result.then(finished, () => {
      finished();
      if (latest === entry) latest = null;
    });
    return result;
  };
}

function trimTrailingHorizontalSpace(line: string): string {
  let end = line.length;
  while (end > 0) {
    const ch = line.charCodeAt(end - 1);
    if (ch !== 32 && ch !== 9) break;
    end -= 1;
  }
  return end === line.length ? line : line.slice(0, end);
}

/**
 * Tidies raw recognised text: trims trailing spaces, collapses runs of blank
 * lines, and drops lines that are only stray marks. With `joinLines`, the
 * lines of each paragraph are merged and words hyphenated across a line break
 * are rejoined.
 */
export function cleanText(raw: string, options: OcrOptions = { joinLines: false }): string {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => trimTrailingHorizontalSpace(line).replace(/[ \t]{2,}/g, ' '))
    // A line with no letter or digit is almost always noise from a border or smudge.
    .filter((line) => line === '' || /[\p{L}\p{N}]/u.test(line));

  const paragraphs: string[][] = [[]];
  for (const line of lines) {
    if (line === '') {
      if ((paragraphs.at(-1) ?? []).length > 0) paragraphs.push([]);
    } else {
      paragraphs.at(-1)?.push(line.trimStart());
    }
  }

  return paragraphs
    .filter((paragraph) => paragraph.length > 0)
    .map((paragraph) => {
      if (!options.joinLines) return paragraph.join('\n');
      let text = '';
      for (const line of paragraph) {
        if (text.endsWith('-') && /^\p{Ll}/u.test(line)) text = text.slice(0, -1) + line;
        else text += (text ? ' ' : '') + line;
      }
      return text;
    })
    .join('\n\n');
}

export function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

export function confidenceGrade(confidence: number): { tone: Tone; label: string } {
  if (confidence >= 85) return { tone: 'ok', label: s.highConfidence };
  if (confidence >= 60) return { tone: 'warn', label: s.moderateConfidenceCheckNamesAnd };
  return { tone: 'danger', label: s.lowConfidenceExpectMistakes };
}

export function ocrReadout(rawText: string, confidence: number, options: OcrOptions): Readout {
  const text = cleanText(rawText, options);
  if (!text) {
    return {
      summary: { tone: 'warn', text: s.noTextWasFound },
      sections: [
        {
          kind: 'note',
          tone: 'neutral',
          text: s.tryASharperImage,
        },
      ],
    };
  }
  const grade = confidenceGrade(confidence);
  const words = countWords(text);
  return {
    summary: {
      tone: grade.tone,
      text: s.recognised(
        words,
        words === 1 ? s.word : s.words,
        grade.label,
        Math.round(confidence),
      ),
    },
    sections: [{ kind: 'code', title: s.recognisedText, text, wrap: true }],
  };
}
