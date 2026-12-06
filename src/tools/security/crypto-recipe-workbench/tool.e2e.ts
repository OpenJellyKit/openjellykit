import {
  expect,
  goOffline,
  openTool,
  savedFile,
  savedForOffline,
  test,
  type PageWatch,
} from '@e2e/support';
import type { Page } from '@playwright/test';

async function addStep(page: Page, op: string) {
  await page.getByRole('combobox', { name: 'Operation' }).selectOption(op);
  await page.getByRole('button', { name: 'Add step' }).click();
}

// The framework keeps an empty alert region of its own on every page.
const failure = (page: Page) => page.getByRole('alert').filter({ hasText: /Step \d+, / });

/**
 * An edit made while a run is starting cancels that run, and cancelling stops its worker. WebKit
 * reports the scripts the stopped worker was still loading as cancelled requests; the page sees
 * no error. Only the site's chunks, cancelled, are let through; a request off the site is still
 * reported as one.
 */
function allowStoppedWorker(watch: PageWatch) {
  watch.allow(
    /^request failed: https?:\/\/[^/\s]+\/_next\/static\/chunks\/[\w-]+\.js Load request cancelled$/,
    'a superseded run stops its worker while the worker is still loading its own chunks',
  );
}

const result = (page: Page) => page.getByRole('textbox', { name: 'Result', exact: true });

test('hashes with Web Crypto and hash-wasm in the worker, step by step', async ({
  page,
  watch,
}) => {
  allowStoppedWorker(watch);
  await openTool(page, 'security/crypto-recipe-workbench');
  await page.getByRole('textbox', { name: 'Input text' }).fill('abc');
  await addStep(page, 'sha-256');
  await addStep(page, 'hex-encode');
  await expect(result(page)).toHaveValue(
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  await expect(page.getByText('32 bytes out', { exact: false })).toBeVisible();

  await page.getByRole('combobox', { name: 'Operation' }).selectOption('blake3');
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByRole('button', { name: 'Move step 3 up' }).click();
  await expect(page.getByRole('heading', { name: 'Step 2: BLAKE3' })).toBeVisible();
  // Focus stays with the moved step, so the keyboard can keep moving it.
  await expect(page.getByRole('button', { name: 'Move step 2 up' })).toBeFocused();
  await page.getByRole('button', { name: 'Remove step 1' }).click();
  await expect(result(page)).toHaveValue(
    '6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85',
  );
});

test('stops at a failing step and names it', async ({ page, watch }) => {
  allowStoppedWorker(watch);
  await openTool(page, 'security/crypto-recipe-workbench');
  await page.getByRole('textbox', { name: 'Input text' }).fill('abc');
  // A raw digest is not Base64 text, so step 2 fails.
  await addStep(page, 'sha-1');
  await addStep(page, 'base64-decode');
  await addStep(page, 'hex-encode');
  await expect(failure(page)).toContainText('Step 2, From Base64');
  await expect(page.getByText('Not run: a step above it failed.')).toBeVisible();
  await page
    .getByRole('listitem', { name: 'Step 2: From Base64' })
    .getByText('Use this step')
    .click();
  await expect(failure(page)).toHaveCount(0);
  await expect(result(page)).toHaveValue('a9993e364706816aba3e25717850c26c9cd0d89d');
  await expect(page.getByText('Turned off: its input passes through unchanged.')).toBeVisible();
});

test('runs the example, warns before copying its key, and reloads a recipe', async ({
  page,
  watch,
}) => {
  allowStoppedWorker(watch);
  await openTool(page, 'security/crypto-recipe-workbench');
  await page.getByRole('button', { name: 'Load the example' }).click();
  await expect(page.getByRole('heading', { name: 'Step 2: AES-GCM encrypt' })).toBeVisible();
  await expect(result(page)).toHaveValue(/^[A-Za-z0-9_-]{40,}$/);

  await page.getByRole('button', { name: 'Copy recipe' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'This recipe contains a key or password' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy without keys' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  const recipe = JSON.stringify({
    format: 'byte-recipe',
    version: 1,
    steps: [
      { op: 'gzip-compress', params: { level: 9 } },
      { op: 'gzip-decompress' },
      { op: 'crc32' },
      { op: 'hex-encode', params: { case: 'upper' } },
    ],
  });
  await page.getByRole('textbox', { name: 'Paste a recipe' }).fill(recipe);
  await page.getByRole('button', { name: 'Load recipe', exact: true }).click();
  await page.getByRole('textbox', { name: 'Input text' }).fill('123456789');
  await expect(result(page)).toHaveValue('CBF43926');

  await page.getByRole('textbox', { name: 'Paste a recipe' }).fill('{"format":"byte-recipe"}');
  await page.getByRole('button', { name: 'Load recipe', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'not a recipe' })).toBeVisible();
});

test('takes a file and downloads the result', async ({ page, watch }) => {
  allowStoppedWorker(watch);
  await openTool(page, 'security/crypto-recipe-workbench');
  await page.getByRole('radio', { name: 'File' }).check({ force: true });
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'data.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from([0, 1, 2, 255]),
    });
  await expect(page.getByText('data.bin, 4 B')).toBeVisible();
  await addStep(page, 'gzip-compress');
  await expect(page.getByText('Result: ', { exact: false })).toBeVisible();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download', exact: true }).click(),
  );
  expect(saved.name).toBe('data.gz');
  expect([...saved.bytes.subarray(0, 2)]).toEqual([0x1f, 0x8b]);
});

test('an edit made while a run is starting still ends in the right result', async ({
  page,
  watch,
}) => {
  allowStoppedWorker(watch);
  await openTool(page, 'security/crypto-recipe-workbench');
  await page.getByRole('textbox', { name: 'Input text' }).fill('The quick brown fox');
  await addStep(page, 'hmac');
  await addStep(page, 'hex-encode');
  const key = page
    .getByRole('listitem', { name: 'Step 1: HMAC' })
    .getByRole('textbox', { name: 'Key' });
  // Each pause is a little longer than the page waits before it runs: every key starts a run
  // that the next key stops, the first ones while the worker is still loading its code.
  await key.pressSequentially('secret-key-0123', { delay: 300 });
  await expect(result(page)).toHaveValue(
    '7acdd033b0ee382cfa7194dca5118ddcaa0a9e19293fa3d2ec650013a5ec283a',
  );
});

test('runs a recipe offline once the page has been opened', async ({
  page,
  watch,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'only Chromium can take a page and its worker offline');
  allowStoppedWorker(watch);
  await openTool(page, 'security/crypto-recipe-workbench');
  expect(await savedForOffline(page)).toBe('ready');
  await goOffline(page);
  await page.reload();
  await expect(page.locator('[data-tool-ready]')).toBeAttached({ timeout: 30_000 });
  await page.getByRole('textbox', { name: 'Input text' }).fill('abc');
  await addStep(page, 'gzip-compress');
  await addStep(page, 'gzip-decompress');
  await addStep(page, 'sha3-256');
  await addStep(page, 'hex-encode');
  await expect(result(page)).toHaveValue(
    '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532',
  );
});

test('shows no step outputs once the input they came from is gone', async ({ page, watch }) => {
  allowStoppedWorker(watch);
  await openTool(page, 'security/crypto-recipe-workbench');
  await page.getByRole('textbox', { name: 'Input text' }).fill('abc');
  await addStep(page, 'sha-256');
  const output = page.getByRole('region', { name: 'Output of step 1' });
  await expect(output).toHaveText(
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  await page.getByRole('radio', { name: 'File' }).check({ force: true });
  await expect(page.getByText('No file yet')).toBeVisible();
  // The text's digest is not this input's: with no file there is nothing to show under the step.
  await expect(output).toHaveCount(0);
});
