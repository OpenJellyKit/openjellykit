import { describe, expect, it } from 'vitest';
import {
  MAX_STEPS,
  OPERATIONS,
  getOperation,
  hasSecrets,
  parseRecipe,
  runRecipe,
  type RecipeRun,
} from '@/engines/byte-recipe';
import { ToolError } from '@/lib/errors';
import {
  MAX_COPY_CHARS,
  RESULT_PREVIEW_BYTES,
  STEP_PREVIEW_BYTES,
  addStep,
  canCopy,
  copyableResult,
  loadRecipe,
  moveStep,
  pickerOptions,
  recipeJson,
  removeStep,
  resultFileName,
  resultPreview,
  sampleSteps,
  setEnabled,
  setParam,
  stepPreview,
  summarize,
  toRecipe,
  writtenLength,
  type EditorStep,
} from './logic';
import { s } from './strings';

const enc = (text: string) => new TextEncoder().encode(text);

function build(...ops: string[]): EditorStep[] {
  let steps: EditorStep[] = [];
  ops.forEach((op, index) => {
    steps = addStep(steps, op, index + 1);
  });
  return steps;
}

describe('the picker', () => {
  it('lists every operation once, labelled with its category', () => {
    const options = pickerOptions();
    expect(options.map((option) => option.value).sort()).toEqual(
      OPERATIONS.map((operation) => operation.id).sort(),
    );
    expect(options.find((option) => option.value === 'sha-256')?.label).toBe('Hash: SHA-256');
    expect(options[0]?.label.startsWith('Encode: ')).toBe(true);
  });
});

describe('editing steps', () => {
  it('adds steps at their defaults, up to the limit', () => {
    const steps = build('hex-encode');
    expect(steps).toEqual([
      { op: 'hex-encode', params: { case: 'lower', separator: 'none' }, enabled: true, key: 1 },
    ]);
    let full: EditorStep[] = [];
    for (let index = 0; index < MAX_STEPS; index += 1) full = addStep(full, 'md5', index);
    expect(() => addStep(full, 'md5', 99)).toThrow(s.tooManySteps(MAX_STEPS));
  });

  it('moves a step up and down and keeps its key, and ignores moves past the ends', () => {
    const steps = build('md5', 'sha-1', 'sha-256');
    expect(moveStep(steps, 2, -1).map((step) => step.op)).toEqual(['md5', 'sha-256', 'sha-1']);
    expect(moveStep(steps, 0, 1).map((step) => step.key)).toEqual([2, 1, 3]);
    expect(moveStep(steps, 0, -1)).toEqual(steps);
    expect(moveStep(steps, 2, 1)).toEqual(steps);
    expect(moveStep(steps, 7, 1)).toEqual(steps);
    expect(moveStep(steps, 0, -1)).not.toBe(steps);
  });

  it('removes, turns off and configures one step without touching the others', () => {
    const steps = build('md5', 'hex-encode', 'sha-1');
    expect(removeStep(steps, 1).map((step) => step.op)).toEqual(['md5', 'sha-1']);
    expect(removeStep(steps, 5)).toEqual(steps);
    const off = setEnabled(steps, 0, false);
    expect(off[0]?.enabled).toBe(false);
    expect(off[1]?.enabled).toBe(true);
    const upper = setParam(steps, 1, 'case', 'upper');
    expect(upper[1]?.params.case).toBe('upper');
    expect(steps[1]?.params.case).toBe('lower');
    expect(toRecipe(upper)[1]).toEqual({
      op: 'hex-encode',
      params: { case: 'upper', separator: 'none' },
      enabled: true,
    });
  });
});

describe('the recipe JSON', () => {
  it('round-trips through the editor, with fresh keys', () => {
    const steps = setEnabled(
      setParam(build('gzip-compress', 'base64-encode'), 0, 'level', 9),
      1,
      false,
    );
    const loaded = loadRecipe(recipeJson(steps, true), 40);
    expect(loaded.map((step) => step.key)).toEqual([40, 41]);
    expect(toRecipe(loaded)).toEqual(toRecipe(steps));
  });

  it('leaves keys and passwords out when asked, and keeps everything else', () => {
    const steps = sampleSteps(1);
    expect(hasSecrets(toRecipe(steps))).toBe(true);
    const without = parseRecipe(recipeJson(steps, false));
    expect(hasSecrets(without)).toBe(false);
    expect(without[1]?.params.nonce).toBe(steps[1]?.params.nonce);
    expect(parseRecipe(recipeJson(steps, true))[1]?.params.key).toBe(steps[1]?.params.key);
  });

  it('refuses pasted text that is not a recipe, with the engine’s words', () => {
    expect(() => loadRecipe('{"steps": 3}', 1)).toThrow(ToolError);
    expect(() => loadRecipe('nonsense', 1)).toThrow('not valid JSON');
  });
});

describe('the example', () => {
  it('compresses, seals and encodes under a fresh random key and nonce', async () => {
    const steps = sampleSteps(10);
    expect(steps.map((step) => step.op)).toEqual([
      'gzip-compress',
      'aes-gcm-encrypt',
      'base64-encode',
    ]);
    expect(steps.map((step) => step.key)).toEqual([10, 11, 12]);
    expect(steps[1]?.params.key).toMatch(/^[0-9a-f]{64}$/);
    expect(steps[1]?.params.nonce).toMatch(/^[0-9a-f]{24}$/);
    expect(sampleSteps(1)[1]?.params.key).not.toBe(steps[1]?.params.key);

    const run = await runRecipe(enc(s.sampleText), toRecipe(steps));
    expect(run.failure).toBeNull();
    expect(new TextDecoder().decode(run.output)).toMatch(/^[A-Za-z0-9_-]+$/);

    // It decrypts back with the same key and nonce.
    const gcm = steps[1]?.params ?? {};
    const back = await runRecipe(run.output, [
      { op: 'base64-decode', params: {}, enabled: true },
      {
        op: 'aes-gcm-decrypt',
        params: { key: gcm.key ?? '', nonce: gcm.nonce ?? '', aad: '' },
        enabled: true,
      },
      { op: 'gzip-decompress', params: {}, enabled: true },
    ]);
    expect(new TextDecoder().decode(back.output)).toBe(s.sampleText);
  });

  it('uses the random source it is given', () => {
    const steps = sampleSteps(1, () => 'ab');
    expect(steps[1]?.params.key).toBe('ab');
  });
});

describe('previews and the result', () => {
  it('keeps step previews short and the data whole', () => {
    const bytes = new Uint8Array(1000).fill(0x61);
    const shown = stepPreview(bytes, 'auto', true);
    expect(shown.text).toHaveLength(STEP_PREVIEW_BYTES);
    expect(shown.truncated).toBe(true);
    expect(bytes).toHaveLength(1000);
    const big = new Uint8Array(RESULT_PREVIEW_BYTES + 10);
    expect(resultPreview(big, 'hex', false).text).toHaveLength(RESULT_PREVIEW_BYTES * 2);
  });

  it('shows Unicode as text and other bytes as hex in the automatic view', () => {
    expect(stepPreview(enc('Grüße 😀'), 'auto', true).text).toBe('Grüße 😀');
    expect(stepPreview(Uint8Array.of(0xc3, 0x28), 'auto', false).text).toBe('c328');
    expect(stepPreview(Uint8Array.of(0xc3, 0x28), 'base64', false).text).toBe('wyg=');
  });

  it('copies the whole result in the chosen form, and refuses one too large to copy', () => {
    const bytes = new Uint8Array(300).fill(0x62);
    expect(copyableResult(bytes, 'auto', true)).toHaveLength(300);
    expect(copyableResult(bytes, 'hex', true)).toHaveLength(600);
    expect(writtenLength(bytes, 'base64', true)).toBe(400);
    expect(writtenLength(bytes, 'auto', false)).toBe(600);
    const large = new Uint8Array(MAX_COPY_CHARS / 2 + 1);
    expect(canCopy(large, 'auto', true)).toBe(true);
    expect(canCopy(large, 'hex', true)).toBe(false);
    expect(() => copyableResult(large, 'hex', true)).toThrow('too large to copy');
  });

  it('names the download after the input file and the last step', () => {
    const recipe = toRecipe(build('gzip-compress'));
    expect(resultFileName('notes.txt', recipe, false)).toBe('notes.gz');
    expect(resultFileName(null, recipe, false)).toBe('result.gz');
    expect(resultFileName('.env', toRecipe(build('sha-256')), false)).toBe('.env.bin');
    expect(resultFileName(null, [], true)).toBe('result.txt');
  });

  it('sums up a run in one sentence', async () => {
    const recipe = toRecipe(build('sha-256', 'hex-encode'));
    const done = await runRecipe(enc('abc'), recipe);
    expect(summarize(done, recipe)).toEqual({ tone: 'ok', text: s.summaryDone('64 bytes', 2) });
    const empty = await runRecipe(enc('abc'), []);
    expect(summarize(empty, [])).toEqual({ tone: 'neutral', text: s.summaryNoSteps('3 bytes') });
    const failing = toRecipe(build('base64-decode'));
    const failed: RecipeRun = await runRecipe(enc('***'), failing);
    expect(summarize(failed, failing)).toEqual({ tone: 'danger', text: s.summaryFailed(1) });
    expect(getOperation('base64-decode')).toBeDefined();
  });
});

describe('review probes', () => {
  it('previews a 16 MiB binary result from its start only, in every view', () => {
    const big = new Uint8Array(16 * 1024 * 1024).map((_, index) => index % 256);
    const hex = resultPreview(big, 'auto', false);
    expect(hex.form).toBe('hex');
    expect(hex.truncated).toBe(true);
    expect(hex.text).toHaveLength(RESULT_PREVIEW_BYTES * 2);
    expect(hex.text.startsWith('000102')).toBe(true);
    const base64 = resultPreview(big, 'base64', false);
    expect(base64.text.length).toBeLessThanOrEqual(Math.ceil(RESULT_PREVIEW_BYTES / 3) * 4);
    expect(stepPreview(big, 'text', false).lossy).toBe(true);
  });

  it('carries text with a byte order mark, emoji and combining marks through a round trip', async () => {
    const text = '﻿é 👩🏽‍💻 東京 \u0000 end';
    const recipe = toRecipe(
      build('gzip-compress', 'base64-encode', 'base64-decode', 'gzip-decompress'),
    );
    const run = await runRecipe(enc(text), recipe);
    expect(run.failure).toBeNull();
    expect(run.utf8).toBe(true);
    expect(copyableResult(run.output, 'auto', run.utf8)).toBe(text);
  });

  it('keeps a key typed into a step out of the copy without keys, whatever its step', () => {
    let steps = build('hmac', 'aes-cbc-encrypt', 'pbkdf2-sha256', 'envelope-decrypt');
    steps = setParam(steps, 0, 'key', 'hmac-secret');
    steps = setParam(steps, 1, 'key', 'ab'.repeat(16));
    steps = setParam(steps, 2, 'passwordFrom', 'field');
    steps = setParam(steps, 2, 'password', 'pbkdf2-secret');
    steps = setParam(steps, 3, 'password', 'envelope-secret');
    expect(hasSecrets(toRecipe(steps))).toBe(true);
    const without = recipeJson(steps, false);
    for (const secret of ['hmac-secret', 'ab'.repeat(16), 'pbkdf2-secret', 'envelope-secret']) {
      expect(without).not.toContain(secret);
      expect(recipeJson(steps, true)).toContain(secret);
    }
    expect(hasSecrets(parseRecipe(without))).toBe(false);
  });
});
