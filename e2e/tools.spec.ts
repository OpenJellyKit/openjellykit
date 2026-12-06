import { truncateSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import jsQR from 'jsqr';
import {
  canEncode,
  expect,
  jpegSize,
  makePdf,
  makePng,
  makeWav,
  makeZip,
  openTool,
  otherWayToSave,
  pdfPageWidths,
  pngSize,
  readDownload,
  savedFile,
  sha256,
  shrinkLargeDecodes,
  test,
  toolReady,
  unzip,
  watchPage,
  wavSeconds,
} from './support';

/*
 * Real interactions with the exemplar tools, one per shell and per engine.
 * File tools are driven with genuine files built in memory, and what they
 * produce is downloaded and inspected, not just checked for existing.
 */

const input = (page: Page, name: string | RegExp) => page.getByRole('textbox', { name });

/** The tool's own error message. (Next.js keeps a route announcer with the same role outside <main>.) */
const alert = (page: Page) => page.getByRole('main').getByRole('alert');

async function download(page: Page, trigger: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent('download'), trigger()]);
  return file;
}

test.describe('text shell', () => {
  test('JSON formatter formats, minifies, sorts and locates errors', async ({ page }) => {
    const watch = watchPage(page);
    await openTool(page, 'code/json-formatter');
    const source = input(page, 'JSON');
    const result = input(page, 'Result');

    await source.fill('{"b":1,"a":{"id":12345678901234567890}}');
    await expect(result).toHaveValue(
      '{\n  "b": 1,\n  "a": {\n    "id": 12345678901234567890\n  }\n}',
    );
    await expect(page.getByText('Valid JSON: an object with 2 keys.')).toBeVisible();

    await page.getByText('Minify', { exact: true }).click();
    await page.getByRole('switch', { name: 'Sort keys' }).check();
    await expect(result).toHaveValue('{"a":{"id":12345678901234567890},"b":1}');

    const saved = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save minified.json' }).click(),
    );
    expect(saved.name).toBe('minified.json');
    expect(saved.bytes.toString()).toBe('{"a":{"id":12345678901234567890},"b":1}');

    await source.fill('{\n  "a": 1,\n  "b": oops\n}');
    await expect(alert(page)).toContainText('That is not valid JSON.');
    await expect(alert(page)).toContainText('Line 3, column 8');

    await page.getByRole('button', { name: 'Load sample input' }).click();
    // Still minified with sorted keys, and the 20-digit id and "89.50" are untouched.
    await expect(result).toHaveValue(/"price":89\.50,"qty":1,"sku":"KB-104"/);
    await expect(result).toHaveValue(/"id":12345678901234567890/);
    await page.getByRole('button', { name: 'Clear input' }).click();
    await expect(result).toHaveValue('');
    watch.assertClean();
  });

  test('JSON formatter opens a dropped-in file and copies the result', async ({
    page,
    context,
    browserName,
  }) => {
    // Only Chromium lets a test grant clipboard access and read the clipboard back.
    const canReadBack = browserName === 'chromium';
    if (canReadBack) await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openTool(page, 'code/json-formatter');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'data.json',
      mimeType: 'application/json',
      buffer: Buffer.from('[1,2,3]'),
    });
    await expect(input(page, 'Result')).toHaveValue('[\n  1,\n  2,\n  3\n]');
    await page.getByRole('button', { name: 'Copy result' }).click();
    if (canReadBack) {
      await expect(page.getByText('Copied to clipboard')).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        '[\n  1,\n  2,\n  3\n]',
      );
    } else {
      // Elsewhere the browser decides. Either way the tool must say what happened.
      await expect(
        page.getByText(/^(Copied to clipboard|Copying was blocked by the browser)$/),
      ).toBeVisible();
    }
  });

  test('refuses text over the tool’s limit, pasted or opened, and says how much it takes', async ({
    page,
  }) => {
    await openTool(page, 'code/jwt-decoder');
    const token = input(page, 'Token');
    await token.fill('x'.repeat(2 * 1024 * 1024));
    await expect(alert(page)).toContainText('That is 2 MB of text. This tool works on up to 1 MB.');
    await expect(alert(page)).toContainText('Nothing was changed.');
    // The text never reached the tool.
    await expect(token).toHaveValue('');

    await openTool(page, 'code/json-formatter');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'huge.json',
      mimeType: 'application/json',
      buffer: Buffer.alloc(6 * 1024 * 1024, 0x20),
    });
    await expect(alert(page)).toContainText('huge.json is 6 MB. This tool takes files up to 5 MB.');
    await expect(input(page, 'JSON')).toHaveValue('');
    // A file that fits clears the message and loads.
    await page.locator('input[type="file"]').setInputFiles({
      name: 'ok.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"a":1}'),
    });
    await expect(input(page, 'Result')).toHaveValue('{\n  "a": 1\n}');
    await expect(alert(page)).toHaveCount(0);
  });

  test('Base64 encodes Unicode and swaps to decode it back', async ({ page }) => {
    await openTool(page, 'code/base64');
    await input(page, 'Input').fill('héllo wörld 👋');
    await expect(input(page, 'Result')).toHaveValue('aMOpbGxvIHfDtnJsZCDwn5GL');
    await page.getByRole('button', { name: 'Use output as input and reverse' }).click();
    await expect(input(page, 'Input')).toHaveValue('aMOpbGxvIHfDtnJsZCDwn5GL');
    await expect(input(page, 'Result')).toHaveValue('héllo wörld 👋');
    await input(page, 'Input').fill('not base64 !!!');
    await expect(alert(page)).toContainText('That is not valid Base64.');
  });

  test('a swap whose output is over the limit changes nothing, options included', async ({
    page,
  }) => {
    // The tool with the smallest limit and the largest output keeps the text
    // small: every megabyte in a text area costs seconds on a two-core runner.
    // 400 KB fits the 1 MB limit; as hex bytes ("54 68 65 …") it is 1.2 MB and
    // does not.
    await openTool(page, 'code/text-to-hex');
    const plain = 'The quick brown fox jumps over the lazy dog. '.repeat(9_000);
    await input(page, 'Input').fill(plain);
    await expect(input(page, 'Result')).toHaveValue(/^54 68 65 /);
    await page.getByRole('button', { name: 'Use output as input and reverse' }).click();
    await expect(alert(page)).toContainText('This tool works on up to 1 MB.');
    await expect(alert(page)).toContainText('Nothing was changed.');
    await expect(page.getByRole('radio', { name: 'Text to numbers' })).toBeChecked();
    await expect(input(page, 'Input')).toHaveValue(plain);
    await expect(input(page, 'Result')).toHaveValue(/^54 68 65 /);
  });

  test('CSV converts to JSON with a lazily loaded parser, and back', async ({ page }) => {
    await openTool(page, 'data/csv-json-converter');
    await page.getByRole('button', { name: 'Load sample input' }).click();
    const result = input(page, 'Result');
    await expect(result).toHaveValue(/"customer": "Okafor, Avery"/);
    await expect(result).toHaveValue(/"total": "128.40"/);
    await expect(page.getByText('3 rows and 5 columns converted, comma-separated.')).toBeVisible();

    await page.getByRole('switch', { name: 'Detect numbers and booleans' }).check();
    await expect(result).toHaveValue(/"paid": true/);

    await page.getByRole('button', { name: 'Use output as input and reverse' }).click();
    await expect(result).toHaveValue(
      /^order_id,customer,city,total,paid\n1001,"Okafor, Avery",Lisbon,128.4,true/,
    );
  });

  test('case converter changes style from a menu', async ({ page }) => {
    await openTool(page, 'text/case-converter');
    await input(page, 'Text').fill('the lord of the rings');
    await expect(input(page, 'Converted')).toHaveValue('The Lord of the Rings');
    await page.getByRole('combobox', { name: 'Convert to' }).selectOption('snake');
    await expect(input(page, 'Converted')).toHaveValue('the_lord_of_the_rings');
  });
});

test.describe('inspector shell', () => {
  test('word counter counts as you type', async ({ page }) => {
    await openTool(page, 'text/word-counter');
    await expect(page.getByText('Nothing to inspect yet')).toBeVisible();
    await input(page, 'Text').fill('One two three. Four five!\n\nSix.');
    const counts = page.getByRole('region', { name: 'Counts' });
    await expect(counts.locator('dl').first()).toContainText('Words6');
    await expect(counts.locator('dl').first()).toContainText('Sentences3');
    await expect(counts.locator('dl').first()).toContainText('Paragraphs2');
  });

  test('JWT decoder shows claims and validity', async ({ page }) => {
    await openTool(page, 'code/jwt-decoder');
    await page.getByRole('button', { name: 'Load sample input' }).click();
    const decoded = page.getByRole('region', { name: 'Decoded' });
    await expect(decoded).toContainText('HS256');
    await expect(decoded).toContainText('https://auth.example.com');
    await expect(decoded).toContainText('2031-06-05 10:46:40 UTC');
    await expect(decoded.getByRole('status')).toContainText(/expires in|Not valid yet|Expired/);

    await input(page, 'Token').fill('definitely.not');
    await expect(alert(page)).toContainText('That does not look like a JSON Web Token.');
  });

  test('announces the first verdict from a live region that was there before it', async ({
    page,
  }) => {
    await openTool(page, 'code/jwt-decoder');
    const decoded = page.getByRole('region', { name: 'Decoded' });
    // Present and empty while nothing has been inspected.
    const status = decoded.getByRole('status');
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText('');
    const before = await status.elementHandle();
    await page.getByRole('button', { name: 'Load sample input' }).click();
    await expect(status).toContainText(/expires in|Not valid yet|Expired/);
    // The same element, filled in: not a new region inserted with its text.
    expect(await before?.evaluate((node) => node.isConnected && node.textContent)).toMatch(
      /expires in|Not valid yet|Expired/,
    );
    // Read once: the visible verdict is not a second live region.
    await expect(decoded.getByRole('status')).toHaveCount(1);
    await before?.dispose();
  });

  test('regex tester matches in a worker and stops runaway patterns', async ({
    page,
    browserName,
  }) => {
    await openTool(page, 'code/regex-tester');
    await page.getByRole('button', { name: 'Load sample input' }).click();
    const matches = page.getByRole('region', { name: 'Matches', exact: true });
    await expect(matches.getByRole('status')).toContainText('3 matches with flags "g".');
    await expect(matches.locator('mark').first()).toHaveText('avery.okafor@example.com');
    await expect(matches.getByRole('table')).toContainText('1: help+billing');

    await input(page, 'Pattern').fill('(unclosed');
    await expect(alert(page)).toContainText('That pattern is not a valid regular expression.');

    // Catastrophic backtracking: must be cut off, not freeze the page.
    await input(page, 'Pattern').fill('^(a+)+$');
    await input(page, 'Test text').fill(`${'a'.repeat(40)}!`);
    if (browserName === 'webkit') {
      // Safari's engine gives up on a runaway match by itself and reports no
      // match, so the tool's own time limit is never needed there.
      await expect(matches.getByRole('status')).toContainText('No matches.', { timeout: 15_000 });
      await expect(alert(page)).toHaveCount(0);
    } else {
      await expect(alert(page)).toContainText('This pattern took too long and was stopped.', {
        timeout: 15_000,
      });
    }
    // The page is still responsive and a sane pattern works again.
    await input(page, 'Pattern').fill('a{3}');
    await expect(matches.getByRole('status')).toContainText('13 matches', { timeout: 15_000 });
  });

  test('hash generator hashes text and files in a worker and verifies a checksum', async ({
    page,
  }) => {
    await openTool(page, 'security/hash-generator');
    await input(page, 'Text').fill('abc');
    const hashes = page.getByRole('region', { name: 'Hashes' });
    await expect(hashes).toContainText(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    await expect(hashes).toContainText('900150983cd24fb0d6963f7d28e17f72');

    await page.getByText('Base64', { exact: true }).click();
    await expect(hashes).toContainText('ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=');
    await page.getByText('Hex', { exact: true }).click();

    // A 6 MB file spans more than one 4 MB chunk.
    const bytes = Buffer.alloc(6 * 1024 * 1024);
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = (index * 131) % 251;
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'big.bin', mimeType: 'application/octet-stream', buffer: bytes });
    await expect(hashes).toContainText(sha256(bytes), { timeout: 30_000 });
    await expect(hashes).toContainText('Hashes of 6 MB');

    await input(page, 'Compare with (optional)').fill(sha256(bytes).toUpperCase());
    await expect(hashes.getByRole('status')).toContainText(
      'Match: the hash you pasted is the SHA-256 of this input.',
    );
    await input(page, 'Compare with (optional)').fill('deadbeef');
    await expect(hashes.getByRole('status')).toContainText('No match');
  });
});

test.describe('generator shell', () => {
  test('UUID generator makes unique ids in bulk and regenerates', async ({ page }) => {
    await openTool(page, 'code/uuid-generator');
    const items = page.getByRole('region', { name: 'Your UUIDs' }).locator('ol code');
    await expect(items).toHaveCount(5);
    const first = await items.allTextContents();
    for (const uuid of first)
      expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(first).size).toBe(5);

    await page.getByRole('button', { name: 'Generate 5 UUIDs' }).click();
    await expect(items.first()).not.toHaveText(first[0] ?? '');

    await page.getByText('v7 time-ordered', { exact: true }).click();
    await page.getByRole('switch', { name: 'Uppercase' }).check();
    await expect(items.first()).toHaveText(/^[0-9A-F]{8}-[0-9A-F]{4}-7[0-9A-F]{3}-/);

    await input(page, 'How many').fill('40');
    await expect(input(page, 'Generated UUIDs')).toHaveValue(
      /^([0-9A-F-]{36}\n){39}[0-9A-F-]{36}$/,
    );
  });

  test('password generator respects options and loads the strength checker lazily', async ({
    page,
  }) => {
    await openTool(page, 'security/password-generator');
    const output = page.getByLabel('Generated password');
    await expect(output).toHaveText(/^.{20}$/);
    await expect(page.getByRole('meter', { name: 'Password strength' })).toHaveAttribute(
      'aria-valuetext',
      'Very strong',
    );
    // The crack-time estimate comes from a library fetched on demand. A real
    // estimate, not just the end of "calculating": if the library fails to
    // load the readout says "unavailable", and the page watch sees the 404.
    const estimate = page.getByText('Estimated time to crack offline:');
    await expect(estimate).toContainText(/centuries|\d+ years?/, { timeout: 20_000 });
    await expect(estimate).not.toContainText(/calculating|unavailable/);

    await page.getByRole('slider', { name: 'Length' }).fill('8');
    await page.getByRole('switch', { name: 'Symbols (!@#$…)' }).uncheck();
    await page.getByRole('switch', { name: 'Uppercase letters (A-Z)' }).uncheck();
    await page.getByRole('switch', { name: 'Lowercase letters (a-z)' }).uncheck();
    await expect(output).toHaveText(/^[0-9]{8}$/);
    await expect(page.getByRole('meter', { name: 'Password strength' })).toHaveAttribute(
      'aria-valuetext',
      'Weak',
    );

    await page.getByRole('switch', { name: 'Digits (0-9)' }).uncheck();
    await expect(alert(page)).toContainText('Turn on at least one type of character.');
  });
});

test.describe('calculator shell', () => {
  test('unit converter converts and keeps its state in a shareable address', async ({ page }) => {
    await openTool(page, 'calc/unit-converter');
    await input(page, 'Value').fill('5');
    const result = page.getByRole('region', { name: 'Conversions' });
    await expect(result).toContainText('3.106855961 mi');
    await expect(page).toHaveURL(/#value=5$/);

    await page.getByRole('combobox', { name: 'Kind of unit' }).selectOption('temperature');
    await input(page, 'Value').fill('100');
    await expect(result).toContainText('212 °F');
    // The address is written a moment after the value: wait for both, or a stale one is shared.
    await expect(page).toHaveURL(/(?=.*[#&]kind=temperature\b)(?=.*[#&]value=100\b)/);

    // Opening the same address elsewhere restores the calculation.
    const address = page.url();
    await page.goto('/about/');
    await page.goto(address);
    await expect(input(page, 'Value')).toHaveValue('100');
    await expect(page.getByRole('region', { name: 'Conversions' })).toContainText('373.15 K');

    await input(page, 'Value').fill('-300');
    await expect(alert(page)).toContainText('That is below absolute zero.');
    await page.getByRole('button', { name: 'Reset to defaults' }).click();
    await expect(input(page, 'Value')).toHaveValue('1');
  });

  test.describe('number fields as written in the US', () => {
    test.use({ locale: 'en-US' });

    test('keep every digit of a grouped number', async ({ page }) => {
      await openTool(page, 'calc/unit-converter');
      const value = input(page, 'Value');
      await value.fill('250,000');
      await expect(page).toHaveURL(/#value=250000$/);
      await expect(value).toHaveValue('250,000');
      await value.fill('1,234,567.5');
      await expect(page).toHaveURL(/#value=1234567\.5$/);
      await value.fill('1,5');
      await expect(page).toHaveURL(/#value=1\.5$/);
      // Leaving the field shows the number as the tool reads it.
      await value.fill('1,234,567');
      await value.blur();
      await expect(value).toHaveValue('1234567');
    });

    test('say so when the text is not a number', async ({ page }) => {
      await openTool(page, 'calc/unit-converter');
      const value = input(page, 'Value');
      await value.fill('12');
      await value.fill('$12');
      await expect(value).toHaveValue('$12');
      await expect(value).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByRole('main').getByText('Enter a number.')).toBeVisible();
      await expect(page).toHaveURL(/#value=12$/);
    });
  });

  test.describe('number fields as written in Germany', () => {
    test.use({ locale: 'de-DE' });

    test('read a dot as grouping and a comma as the decimal sign', async ({ page }) => {
      await openTool(page, 'calc/unit-converter');
      const value = input(page, 'Value');
      await value.fill('250.000');
      await expect(page).toHaveURL(/#value=250000$/);
      await value.fill('1.234,5');
      await expect(page).toHaveURL(/#value=1234\.5$/);
      await value.fill('250,000');
      await expect(page).toHaveURL(/#value=250$/);
    });

    test('show a decimal with a comma, so editing it never multiplies it by a thousand', async ({
      page,
    }) => {
      await openTool(page, 'calc/unit-converter');
      const value = input(page, 'Value');
      await value.fill('1,12');
      await value.blur();
      await expect(value).toHaveValue('1,12');
      await value.focus();
      // The caret after the last digit, as a tap or click at the end puts it.
      await value.evaluate((field: HTMLInputElement) =>
        field.setSelectionRange(field.value.length, field.value.length),
      );
      await value.pressSequentially('5');
      await expect(page).toHaveURL(/#value=1\.125$/);
    });
  });

  test('a field that takes negatives uses the decimal keypad, with a sign button on touch screens', async ({
    page,
  }) => {
    await openTool(page, 'calc/unit-converter');
    const value = input(page, 'Value');
    await expect(value).toHaveAttribute('inputmode', 'decimal');
    const sign = page.getByRole('button', { name: 'Switch between positive and negative' });
    const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    // The phone projects stand for touch screens; the desktop ones for a mouse.
    expect(coarse).toBe(Boolean(test.info().project.use.hasTouch));
    await value.fill('42');
    await expect(page).toHaveURL(/#value=42$/);
    if (!coarse) {
      // On desktop nothing changes: no button, and Tab moves on to the next field.
      await expect(sign).toBeHidden();
      return;
    }
    const box = await sign.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    // A tap keeps the keyboard up: the field keeps the focus.
    await value.focus();
    await sign.tap();
    await expect(value).toHaveValue('-42');
    await expect(value).toBeFocused();
    await expect(page).toHaveURL(/#value=-42$/);
    // And from the keyboard.
    await sign.focus();
    await page.keyboard.press('Enter');
    await expect(value).toHaveValue('42');
    await expect(page).toHaveURL(/#value=42$/);
    // Starting a negative number in an empty field.
    await value.fill('');
    await value.focus();
    await sign.tap();
    await expect(value).toHaveValue('-');
    await value.press('End');
    await value.pressSequentially('7');
    await expect(page).toHaveURL(/#value=-7$/);
  });

  test('a field that takes no negatives has no sign button', async ({ page }) => {
    await openTool(page, 'business/loan-calculator');
    await expect(input(page, 'Loan amount')).toHaveAttribute('inputmode', 'decimal');
    await expect(page.getByRole('button', { name: /between positive and negative/ })).toHaveCount(
      0,
    );
  });

  test('percentage calculator answers each kind of question', async ({ page }) => {
    await openTool(page, 'calc/percentage-calculator');
    const answer = page.getByRole('region', { name: 'Answer' });
    await expect(answer).toContainText('20% of 150');
    await expect(answer).toContainText('20 ÷ 100 × 150 = 30');
    await page.getByRole('combobox', { name: 'Question' }).selectOption('change');
    await expect(answer).toContainText('+50%');
    await input(page, 'Starting value (X)').fill('0');
    await expect(alert(page)).toContainText('The starting value cannot be zero.');

    // One live region stays mounted through the error, so the result that
    // replaces it is announced.
    const status = answer.getByRole('status');
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText('');
    const kept = await status.elementHandle();
    await input(page, 'Starting value (X)').fill('50');
    await expect(status).toContainText('+50%');
    expect(await kept?.evaluate((node) => node.isConnected)).toBe(true);
    await kept?.dispose();
  });

  test('timestamp converter reads timestamps and dates', async ({ page }) => {
    await openTool(page, 'calc/timestamp-converter');
    const moment = page.getByRole('region', { name: 'This moment' });
    await expect(moment).toContainText('2026-01-01T00:00:00.000Z');
    await expect(moment).toContainText('Thu, 01 Jan 2026 00:00:00 +0000');
    await input(page, 'Timestamp or date').fill('2000-01-01T00:00:00Z');
    await expect(moment).toContainText('946684800');
    await page.getByRole('button', { name: 'Current time' }).click();
    await expect(input(page, 'Timestamp or date')).toHaveValue(/^\d{10}$/);
  });

  test('loan calculator shows repayments and a schedule', async ({ page }) => {
    await openTool(page, 'business/loan-calculator');
    await input(page, 'Loan amount').fill('200000');
    await input(page, 'Interest rate').fill('6');
    await input(page, 'Term').fill('30');
    const result = page.getByRole('region', { name: 'Repayments' });
    await expect(result).toContainText('1,199.10');
    await expect(result).toContainText('30 years');
    await expect(result.getByRole('table').locator('tbody tr')).toHaveCount(30);
    await input(page, 'Extra monthly payment').fill('200');
    await expect(result).toContainText(/sooner and saves/);
  });

  test('keeps what was entered when the skip link is used', async ({ page }) => {
    await openTool(page, 'business/loan-calculator');
    await input(page, 'Loan amount').fill('123456');
    await expect(page).toHaveURL(/#amount=123456$/);
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await skip.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    await expect(input(page, 'Loan amount')).toHaveValue('123456');
    await expect(page).toHaveURL(/#amount=123456$/);
  });

  test('keeps a shared link when the skip link is the first thing used', async ({ page }) => {
    await page.goto('/business/loan-calculator/#amount=123000&years=10');
    await toolReady(page);
    await expect(input(page, 'Loan amount')).toHaveValue('123000');
    // The first stop for the keyboard (e2e/site.spec.ts); Safari only tabs to links when asked to.
    await page.getByRole('link', { name: 'Skip to content' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    await expect(input(page, 'Loan amount')).toHaveValue('123000');
    await expect(input(page, 'Term')).toHaveValue('10');
    await expect(page).toHaveURL(/#amount=123000&years=10$/);
  });

  test('color converter converts and offers a picker', async ({ page }) => {
    await openTool(page, 'design/color-converter');
    await page.getByRole('textbox', { name: 'Color', exact: true }).fill('#ff0000');
    const result = page.getByRole('region', { name: 'Conversions' });
    await expect(result).toContainText('rgb(255 0 0)');
    await expect(result).toContainText('hsl(0 100% 50%)');
    await expect(result).toContainText('oklch(62.8% 0.2577 29.2)');
    await page.getByRole('textbox', { name: 'Color', exact: true }).fill('rebeccapurple');
    await expect(result).toContainText('#663399');
    await page.getByRole('textbox', { name: 'Color', exact: true }).fill('nonsense');
    await expect(alert(page)).toContainText('That is not a color this tool recognises.');
  });
});

test.describe('visual shell', () => {
  test('gradient generator previews and writes CSS', async ({ page }) => {
    await openTool(page, 'design/css-gradient-generator');
    const css = page.getByRole('region', { name: 'CSS', exact: true });
    await expect(css).toContainText('linear-gradient(135deg in oklch, #0b7c78 0%, #7c3aed 100%)');
    const preview = page.getByRole('img', { name: /Linear gradient/ });
    expect(
      await preview.evaluate((element) => getComputedStyle(element).backgroundImage),
    ).toContain('linear-gradient');

    await page.getByText('Radial', { exact: true }).click();
    await page.getByRole('switch', { name: 'Add a middle color' }).check();
    await expect(css).toContainText(
      'radial-gradient(ellipse at center in oklch, #0b7c78 0%, #f59e0b 50%, #7c3aed 100%)',
    );
    await expect(page).toHaveURL(/type=radial/);
  });

  test('QR code generator draws a code that actually scans', async ({ page }) => {
    await openTool(page, 'social/qr-code-generator');
    await input(page, 'Content').fill('https://example.org/menu?table=12');
    const canvas = page.getByRole('img', { name: /QR code containing/ });
    await expect(canvas).toBeVisible();

    await expect
      .poll(
        async () => {
          // One byte per pixel is enough to read a dark code on a light ground,
          // and a short string crosses to the test far faster than a million
          // numbers: on a busy machine the difference is the whole timeout.
          const pixels = await canvas.evaluate((element) => {
            const node = element as HTMLCanvasElement;
            const { width, height, data } = node
              .getContext('2d')!
              .getImageData(0, 0, node.width, node.height);
            let reds = '';
            for (let index = 0; index < data.length; index += 4) {
              reds += String.fromCharCode(data[index] ?? 0);
            }
            return { width, height, reds: btoa(reds) };
          });
          const reds = Buffer.from(pixels.reds, 'base64');
          const rgba = new Uint8ClampedArray(reds.length * 4);
          reds.forEach((value, index) => rgba.set([value, value, value, 255], index * 4));
          return jsQR(rgba, pixels.width, pixels.height)?.data ?? null;
        },
        { timeout: 30_000 },
      )
      .toBe('https://example.org/menu?table=12');

    const svg = await savedFile(page, async () =>
      (await otherWayToSave(page, 'Download SVG')).click(),
    );
    expect(svg.name).toBe('qr-code.svg');
    expect(svg.bytes.toString()).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);

    const png = await download(page, () =>
      page.getByRole('button', { name: /^Save .+\.png/ }).click(),
    );
    const size = pngSize(await readDownload(png));
    expect(size.width).toBe(size.height);
    expect(size.width).toBeGreaterThan(400);

    await input(page, 'Content').fill('');
    await expect(alert(page)).toContainText('Enter the text or link the code should contain.');
  });

  test('social image resizer frames an image at the exact preset size', async ({ page }) => {
    await openTool(page, 'social/social-image-resizer');
    await expect(page.getByText('Choose an image to begin')).toBeVisible();
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: makePng(640, 360) });
    await expect(page.getByText('640 × 360 px')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Preview' })).toContainText('1080 × 1080 px');

    await page.getByRole('combobox', { name: 'Size' }).selectOption('youtube-thumbnail');
    await expect(page.getByRole('region', { name: 'Preview' })).toContainText('1280 × 720 px');
    const file = await savedFile(page, () =>
      page.getByRole('button', { name: /^Save .+\.png/ }).click(),
    );
    expect(file.name).toBe('youtube-thumbnail-1280x720.png');
    expect(pngSize(file.bytes)).toEqual({ width: 1280, height: 720 });

    const jpg = await download(page, async () =>
      (await otherWayToSave(page, 'Save as JPG')).click(),
    );
    expect((await readDownload(jpg)).subarray(0, 3).toString('hex')).toBe('ffd8ff');
    // WebP is offered only where this browser really writes it (not in Safari).
    await expect(await otherWayToSave(page, 'Save as WebP')).toHaveCount(
      (await canEncode(page, 'image/webp')) ? 1 : 0,
    );
  });
});

test.describe('file shell', () => {
  test('image resizer resizes a batch and zips the results', async ({ page }) => {
    await openTool(page, 'image/image-resizer');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'wide.png', mimeType: 'image/png', buffer: makePng(400, 300) },
      { name: 'tall.png', mimeType: 'image/png', buffer: makePng(300, 600) },
    ]);
    await expect(page.getByText('400 × 300 px')).toBeVisible();
    await input(page, 'Width').fill('200');
    await input(page, 'Height').fill('200');
    await page.getByRole('button', { name: 'Resize images' }).click();
    await expect(page.getByText('2 files done', { exact: true })).toBeVisible();

    const one = await download(page, () =>
      page.getByRole('button', { name: 'Save wide-200x150.png', exact: true }).click(),
    );
    expect(pngSize(await readDownload(one))).toEqual({ width: 200, height: 150 });

    const all = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save all as ZIP' }).click(),
    );
    expect(all.name).toBe('resized-images.zip');
    expect(Object.keys(unzip(all.bytes)).sort()).toEqual(['tall-100x200.png', 'wide-200x150.png']);
  });

  test('image compressor converts to WebP and JPEG and reports sizes', async ({ page }) => {
    await openTool(page, 'image/image-compressor');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: makePng(800, 600, { alpha: true }),
    });
    if (await canEncode(page, 'image/webp')) {
      await page.getByLabel('Save as').selectOption('webp');
      await page.getByRole('button', { name: 'Compress images' }).click();
      const webp = await savedFile(page, () =>
        page.getByRole('button', { name: 'Save photo.webp', exact: true }).click(),
      );
      expect(webp.name).toBe('photo.webp');
      expect(webp.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(webp.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
      await expect(page.getByText('1 image compressed', { exact: true })).toBeVisible();
    } else {
      // Safari's engine cannot write WebP. The tool does not offer it, and its
      // first run (Same as original) saves a format this browser writes.
      await expect(page.getByLabel('Save as').locator('option[value="webp"]')).toHaveCount(0);
      await page.getByRole('button', { name: 'Compress images' }).click();
      await expect(page.getByText('1 image compressed', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Save photo.webp', exact: true })).toHaveCount(
        0,
      );
      await expect(
        page.getByRole('button', { name: 'Save photo-min.png', exact: true }),
      ).toBeVisible();
    }

    await page.getByLabel('Save as').selectOption('jpeg');
    await input(page, 'Longest side at most').fill('400');
    await page.getByRole('button', { name: 'Compress images' }).click();
    const jpg = await download(page, () =>
      page.getByRole('button', { name: 'Save photo.jpg', exact: true }).click(),
    );
    const bytes = await readDownload(jpg);
    expect(bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff');
    // Scaled so the longest side is 400, keeping the 4:3 shape.
    expect(jpegSize(bytes)).toEqual({ width: 400, height: 300 });
    // The sizes before and after, and how much smaller it got.
    await expect(page.getByText(/^[\d.]+ (B|KB|MB) → [\d.]+ (B|KB|MB)$/)).toBeVisible();
    await expect(page.getByText(/^→ [\d.]+ (B|KB|MB) \(−\d+(\.\d)?%\)$/)).toBeVisible();
  });

  test('turns away files over the tool’s limits when they are added, unread', async ({ page }) => {
    // Files that exist only as a length: nothing is read, so the refusal is instant.
    const sparse = (name: string, bytes: number) => {
      const file = test.info().outputPath(name);
      writeFileSync(file, '');
      truncateSync(file, bytes);
      return file;
    };
    const MIB = 1024 * 1024;

    await openTool(page, 'image/image-compressor');
    await page.locator('input[type="file"]').setInputFiles(sparse('huge.png', 201 * MIB));
    await expect(alert(page)).toContainText('One file was not added');
    await expect(alert(page)).toContainText(
      'huge.png is 201 MB. This tool takes files up to 200 MB.',
    );
    await expect(page.getByRole('button', { name: 'Compress images' })).toHaveCount(0);
    // A file that fits is taken, and the message goes away.
    await page.locator('input[type="file"]').setInputFiles({
      name: 'small.png',
      mimeType: 'image/png',
      buffer: makePng(40, 30),
    });
    await expect(page.getByRole('button', { name: 'Compress images' })).toBeVisible();
    await expect(alert(page)).toHaveCount(0);

    await openTool(page, 'image/image-to-text');
    await page.locator('input[type="file"]').setInputFiles(sparse('scan.png', 51 * MIB));
    await expect(alert(page)).toContainText(
      'scan.png is 51 MB. This tool takes files up to 50 MB.',
    );
  });

  test('rejects files of the wrong type with a clear message', async ({ page }) => {
    await openTool(page, 'pdf/merge-pdf');
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
    await expect(alert(page)).toContainText('notes.txt was not added');
    await expect(alert(page)).toContainText('Merge PDF cannot take notes.txt (Plain text).');
  });

  test('merge PDF joins files in the chosen order', async ({ page }) => {
    const watch = watchPage(page);
    await openTool(page, 'pdf/merge-pdf');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'first.pdf', mimeType: 'application/pdf', buffer: await makePdf(2, 100) },
      { name: 'second.pdf', mimeType: 'application/pdf', buffer: await makePdf(3, 500) },
    ]);
    await expect(page.getByText('2 pages')).toBeVisible();
    await expect(page.getByText('3 pages')).toBeVisible();

    // Reorder with the keyboard-operable buttons: second.pdf goes first.
    await page.getByRole('button', { name: 'Move second.pdf up' }).click();
    await page.getByRole('button', { name: 'Merge PDFs' }).click();
    const result = page.getByRole('region', { name: 'Result' });
    await expect(result).toContainText('second-merged.pdf');

    const merged = await download(page, () =>
      result.getByRole('button', { name: 'Download second-merged.pdf' }).click(),
    );
    expect(await pdfPageWidths(await readDownload(merged))).toEqual([500, 510, 520, 100, 110]);
    watch.assertClean();
  });

  test('merge PDF needs two files and explains a broken one', async ({ page }) => {
    await openTool(page, 'pdf/merge-pdf');
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'only.pdf', mimeType: 'application/pdf', buffer: await makePdf(1) });
    await expect(page.getByRole('button', { name: 'Merge PDFs' })).toBeDisabled();
    await expect(page.getByText('Add at least 2 files to continue.')).toBeVisible();

    await page.locator('input[type="file"]').setInputFiles({
      name: 'broken.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('not really a pdf'),
    });
    await page.getByRole('button', { name: 'Merge PDFs' }).click();
    await expect(alert(page)).toContainText('“broken.pdf” could not be read as a PDF.');
  });

  test('split PDF extracts page ranges into separate files', async ({ page }) => {
    await openTool(page, 'pdf/split-pdf');
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: await makePdf(5) });
    await expect(page.getByText('5 pages')).toBeVisible();
    await input(page, 'Pages').fill('1-2, 5');
    await page.getByRole('button', { name: 'Split PDF' }).click();
    await expect(page.getByText(/in 2 files/)).toBeVisible();

    const zip = await download(page, () =>
      page.getByRole('button', { name: 'Save all as ZIP' }).click(),
    );
    const files = unzip(await readDownload(zip));
    expect(Object.keys(files).sort()).toEqual(['report-page-5.pdf', 'report-pages-1-2.pdf']);

    await page.getByText('Show 2 files').click();
    const part = await download(page, () =>
      page.getByRole('button', { name: 'Save report-pages-1-2.pdf', exact: true }).click(),
    );
    expect(await pdfPageWidths(await readDownload(part))).toEqual([10, 20]);

    await input(page, 'Pages').fill('4-9');
    await page.getByRole('button', { name: 'Split PDF' }).click();
    await expect(alert(page)).toContainText('goes past the end of the document');
    await expect(alert(page)).toContainText('This PDF has 5 pages.');
  });

  test('zip maker and zip extractor round-trip files', async ({ page }) => {
    await openTool(page, 'files/zip-maker');
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'hello.txt', mimeType: 'text/plain', buffer: Buffer.from('Hello, world') },
      { name: 'data.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') },
    ]);
    await input(page, 'Archive name').fill('bundle');
    await page.getByRole('button', { name: 'Create zip' }).click();
    const archive = await download(page, () =>
      page.getByRole('button', { name: 'Download bundle.zip' }).click(),
    );
    const packed = await readDownload(archive);
    expect(unzip(packed)).toEqual({ 'hello.txt': 'Hello, world', 'data.json': '{"a":1}' });

    await openTool(page, 'files/zip-extractor');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'archive.zip',
      mimeType: 'application/zip',
      buffer: makeZip({
        'readme.txt': 'read me',
        'docs/guide.md': '# Guide',
        '__MACOSX/._junk': 'x',
      }),
    });
    // Extraction starts by itself; clutter is skipped.
    await expect(page.getByText(/in 2 files/)).toBeVisible();
    await page.getByText('Show 2 files').click();
    const guide = await savedFile(page, () =>
      page.getByRole('button', { name: 'Save docs/guide.md', exact: true }).click(),
    );
    expect(guide.name).toBe('guide.md');
    expect(guide.bytes.toString()).toBe('# Guide');

    await page.getByRole('button', { name: 'Clear' }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'fake.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from('this is not a zip archive at all'),
    });
    await expect(alert(page)).toContainText('This is not a zip archive.');
  });
});

test.describe('document and recognition engines', () => {
  test('PDF to images renders pages with self-hosted pdf.js', async ({ page }) => {
    const watch = watchPage(page);
    await openTool(page, 'pdf/pdf-to-images');
    // Pages are 100, 110 and 120 points wide and 200 tall.
    await page.locator('input[type="file"]').setInputFiles({
      name: 'deck.pdf',
      mimeType: 'application/pdf',
      buffer: await makePdf(3, 100),
    });
    await page.getByRole('button', { name: 'Convert to images' }).click();
    await expect(page.getByText(/in 3 files/)).toBeVisible({ timeout: 30_000 });

    await page.getByText('Show 3 files').click();
    const first = await download(page, () =>
      page.getByRole('button', { name: 'Save deck-page-01.png', exact: true }).click(),
    );
    // 144 DPI doubles the 72-per-inch point size.
    expect(pngSize(await readDownload(first))).toEqual({ width: 200, height: 400 });

    const zip = await download(page, () =>
      page.getByRole('button', { name: 'Save all as ZIP' }).click(),
    );
    expect(Object.keys(unzip(await readDownload(zip))).sort()).toEqual([
      'deck-page-01.png',
      'deck-page-02.png',
      'deck-page-03.png',
    ]);
    watch.assertClean();
  });

  test('image to text reads printed text with self-hosted Tesseract', async ({ page }) => {
    test.setTimeout(180_000);
    const watch = watchPage(page);
    await openTool(page, 'image/image-to-text');

    // Draw a clean "scan" in the browser: black sans-serif text on white.
    const dataUrl = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 260;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#000000';
      context.font = '48px Arial, Helvetica, sans-serif';
      context.fillText('Invoice number 20417', 40, 100);
      context.fillText('Total due 385.00', 40, 190);
      return canvas.toDataURL('image/png');
    });
    await page.locator('input[type="file"]').setInputFiles({
      name: 'scan.png',
      mimeType: 'image/png',
      buffer: Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'),
    });

    const text = page.getByRole('region', { name: 'Text', exact: true });
    await expect(text.getByRole('status')).toContainText('words recognised', { timeout: 150_000 });
    await expect(text).toContainText('Invoice number 20417');
    await expect(text).toContainText('Total due 385.00');

    // Re-formatting does not run recognition again.
    await page.getByRole('switch', { name: 'Join lines into paragraphs' }).check();
    await expect(text).toContainText('Invoice number 20417 Total due 385.00');
    watch.assertClean();
  });
});

test.describe('media engine', () => {
  test('audio trimmer cuts a real WAV file in the browser', async ({ page }) => {
    test.setTimeout(180_000);
    const watch = watchPage(page);
    await openTool(page, 'media/audio-trimmer');
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav(3) });
    await expect(page.getByText('0:03')).toBeVisible();

    await input(page, 'Start at').fill('0:01');
    await input(page, 'End at').fill('0:02');
    await page.getByRole('combobox', { name: 'Save as' }).selectOption('wav');
    await page.getByRole('button', { name: 'Trim audio' }).click();

    const trimmed = await download(page, () =>
      page
        .getByRole('button', { name: 'Save tone-trimmed.wav', exact: true })
        .click({ timeout: 150_000 }),
    );
    const seconds = wavSeconds(await readDownload(trimmed));
    expect(seconds).toBeGreaterThan(0.95);
    expect(seconds).toBeLessThan(1.05);

    // Validation happens before the engine is asked to do anything.
    await input(page, 'Start at').fill('0:05');
    await input(page, 'End at').fill('0:02');
    await page.getByRole('button', { name: 'Trim audio' }).click();
    await expect(alert(page)).toContainText('The end time must be after the start time.');
    watch.assertClean();
  });
});

test.describe('a phone that opens a very large photo at a reduced size', () => {
  // Chrome on Android decodes very large photos at a reduced scale. These tools need far fewer
  // pixels than that leaves, so they keep working, and they show the photo's real size.
  // `pair`: the tool combines several pictures and needs two before it starts.
  // What was made is named by the button that saves it: Save in a file's row, or the name itself
  // (a download) where the one result has no row.
  const cases: {
    route: string;
    shows: string | RegExp;
    action?: [string, string];
    pair?: boolean;
  }[] = [
    {
      route: 'image/app-icon-generator',
      shows: '1600 × 1200 px',
      action: ['Make app icons', 'Save big-app-icons.zip'],
    },
    {
      route: 'image/image-to-ico',
      shows: '1600 × 1200 px',
      action: ['Make ICO files', 'Save big.ico'],
    },
    {
      route: 'image/contact-sheet',
      shows: '1600 × 1200 px',
      action: ['Make contact sheet', 'Download contact-sheet.pdf'],
      pair: true,
    },
    {
      route: 'image/gif-maker',
      shows: '1600 × 1200 px',
      action: ['Make GIF', 'Download animation.gif'],
      pair: true,
    },
    { route: 'image/favicon-generator', shows: '1600 × 1200 px' },
    { route: 'image/image-viewer', shows: /^1600 × 1200 px · PNG/ },
    { route: 'image/image-to-ascii', shows: /\d+ × \d+ characters/ },
    { route: 'image/dominant-color-extractor', shows: /Found \d+ colors/ },
  ];
  for (const { route, shows, action, pair } of cases) {
    test(route, async ({ page }) => {
      await shrinkLargeDecodes(page);
      await openTool(page, route);
      const big = { name: 'big.png', mimeType: 'image/png', buffer: makePng(1600, 1200) };
      await page
        .locator('input[type="file"]')
        .first()
        .setInputFiles(pair ? [big, { ...big, name: 'big-2.png' }] : big);
      await expect(page.getByText(shows).first()).toBeVisible();
      if (action) {
        await page.getByRole('button', { name: action[0] }).click();
        await expect(page.getByRole('button', { name: action[1], exact: true })).toBeVisible();
      }
      await expect(page.getByText(/This device can open/)).toHaveCount(0);
    });
  }
});

test.describe('the category strip', () => {
  test('brings the section you are in into view on a phone and fades the edges with more', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // The strip under the header; the page and its footer have category lists of their own.
    const strip = page.getByRole('navigation', { name: 'Categories' }).first().getByRole('list');
    const active = strip.locator('[aria-current="page"]');
    const onScreen = async () => {
      const box = await active.boundingBox();
      return box !== null && box.x >= 0 && box.x + box.width <= 390;
    };

    // Files is the last chip: on load, with nobody scrolling, it is wholly on screen.
    await page.goto('/files/');
    await expect(active).toHaveText('Files');
    await expect.poll(onScreen).toBe(true);
    // Only the edge with more beyond it fades.
    await expect(strip).toHaveAttribute('data-more-start', 'true');
    await expect(strip).not.toHaveAttribute('data-more-end');

    // A chip from the middle of the strip is brought to the middle of the screen.
    await page.goto('/design/');
    await expect.poll(onScreen).toBe(true);
    const box = await active.boundingBox();
    expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - 195)).toBeLessThan(24);
    await expect(strip).toHaveAttribute('data-more-start', 'true');
    await expect(strip).toHaveAttribute('data-more-end', 'true');

    // Scrolled back to the start, only the far edge fades.
    await strip.evaluate((element) => {
      element.scrollLeft = 0;
    });
    await expect(strip).not.toHaveAttribute('data-more-start');
    await expect(strip).toHaveAttribute('data-more-end', 'true');
  });
});
