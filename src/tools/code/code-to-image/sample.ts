/* eslint-disable toolbox/no-hardcoded-strings -- the sample is source code and its highlighter tokens, not prose. */
import { code } from '@/lib/strings';

export const SAMPLE_CODE = code`// Retry a flaky task, waiting longer after each failure
export async function withRetry<T>(task: () => Promise<T>, attempts = 4): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= attempts) throw error;
      const delay = 2 ** attempt * 100;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}`;

/**
 * The sample as highlight.js tokenises it for TypeScript, so the page can draw its first preview
 * without downloading the highlighter. A test keeps this in step with the library.
 */
export const SAMPLE_TOKENS: readonly (readonly [string, string | null])[][] = [
  [['// Retry a flaky task, waiting longer after each failure', 'comment']],
  [
    ['export', 'keyword'],
    [' ', null],
    ['async', 'keyword'],
    [' ', null],
    ['function', 'keyword'],
    [' withRetry<T>(', null],
    ['task', 'attr'],
    [': ', null],
    ['() =>', 'function'],
    [' ', null],
    ['Promise', 'title'],
    ['<T>, attempts = ', null],
    ['4', 'number'],
    ['): ', null],
    ['Promise', 'title'],
    ['<T> {', null],
  ],
  [
    ['  ', null],
    ['for', 'keyword'],
    [' (', null],
    ['let', 'keyword'],
    [' attempt = ', null],
    ['1', 'number'],
    ['; ; attempt++) {', null],
  ],
  [
    ['    ', null],
    ['try', 'keyword'],
    [' {', null],
  ],
  [
    ['      ', null],
    ['return', 'keyword'],
    [' ', null],
    ['await', 'keyword'],
    [' ', null],
    ['task', 'title'],
    ['();', null],
  ],
  [
    ['    } ', null],
    ['catch', 'keyword'],
    [' (error) {', null],
  ],
  [
    ['      ', null],
    ['if', 'keyword'],
    [' (attempt >= attempts) ', null],
    ['throw', 'keyword'],
    [' error;', null],
  ],
  [
    ['      ', null],
    ['const', 'keyword'],
    [' delay = ', null],
    ['2', 'number'],
    [' ** attempt * ', null],
    ['100', 'number'],
    [';', null],
  ],
  [
    ['      ', null],
    ['await', 'keyword'],
    [' ', null],
    ['new', 'keyword'],
    [' ', null],
    ['Promise', 'title'],
    ['(', null],
    ['(', 'function'],
    ['resolve', 'params'],
    [') =>', 'function'],
    [' ', null],
    ['setTimeout', 'built_in'],
    ['(resolve, delay));', null],
  ],
  [['    }', null]],
  [['  }', null]],
  [['}', null]],
];
