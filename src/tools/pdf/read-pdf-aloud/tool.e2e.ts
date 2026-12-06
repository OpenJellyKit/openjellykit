import type { Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, openTool, test, watchPage } from '@e2e/support';

async function openSample(page: Page): Promise<void> {
  const pdf = await PDFDocument.create();
  pdf.setLanguage('en-US');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const sheet = pdf.addPage([595.28, 841.89]);
  sheet.drawText('Dr. Smith arrived at noon. It was 3.5 km away!', {
    x: 72,
    y: 760,
    size: 12,
    font,
  });
  sheet.drawText('Then he left.', { x: 72, y: 745, size: 12, font });
  await openTool(page, 'pdf/read-pdf-aloud');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'story.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
}

const SENTENCES = ['Dr. Smith arrived at noon.', 'It was 3.5 km away!', 'Then he left.'];

test('shows the text in sentences and says what this browser can do with speech', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openSample(page);
  const sentences = page.locator('[data-sentence]');
  await expect(sentences).toHaveCount(3, { timeout: 30_000 });
  for (const [index, text] of SENTENCES.entries()) {
    await expect(sentences.nth(index)).toHaveText(text);
  }
  // What this browser really offers, asked of it directly once the tool has
  // finished looking, so that the test checks the one message that fits.
  const verdict = page
    .getByText(
      /^(This browser has no speech synthesis|This browser reports no speech voices|This browser offers only online voices)/,
    )
    .or(page.getByRole('combobox', { name: 'Voice' }));
  await expect(verdict).toBeVisible({ timeout: 15_000 });
  const speech = await page.evaluate(() => {
    const synth = (window as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
    if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') return 'none';
    const voices = synth.getVoices();
    if (voices.length === 0) return 'no-voices';
    const local = voices.filter((voice) => voice.localService === true);
    return local.length === 0 ? 'online-only' : `on-device:${local.length}`;
  });
  test.info().annotations.push({ type: 'speech', description: speech });
  const play = page.getByRole('button', { name: 'Play' });
  if (speech.startsWith('on-device:')) {
    await expect(page.getByRole('combobox', { name: 'Voice' }).locator('option')).toHaveCount(
      Number(speech.split(':')[1]),
    );
    await expect(play).toBeEnabled();
  } else {
    const message = {
      none: 'This browser has no speech synthesis',
      'no-voices': 'This browser reports no speech voices',
      'online-only': 'This browser offers only online voices',
    }[speech];
    await expect(page.getByText(message ?? '', { exact: false })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Voice' })).toHaveCount(0);
    // Nothing can be spoken, and the text is still there to read.
    await expect(play).toBeDisabled();
    await expect(sentences).toHaveCount(3);
  }
  await expect(page.getByText(/there is no audio download/)).toBeVisible();
  watch.assertClean();
});

test('reads with an on-device voice only, highlighting and naming each sentence', async ({
  page,
}) => {
  // A speech engine with one on-device and one online voice, which the test
  // drives: utterances end only when it says so.
  await page.addInitScript(() => {
    type Handler = ((event: { error?: string }) => void) | null;
    class FakeUtterance {
      text: string;
      voice: unknown = null;
      lang = '';
      rate = 1;
      onstart: Handler = null;
      onend: Handler = null;
      onerror: Handler = null;
      onpause: Handler = null;
      onresume: Handler = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const voices = [
      { name: 'Local Voice', lang: 'en-US', localService: true, default: true, voiceURI: 'local' },
      {
        name: 'Cloud Voice',
        lang: 'en-US',
        localService: false,
        default: false,
        voiceURI: 'cloud',
      },
    ];
    const state = { spoken: [] as string[], current: null as FakeUtterance | null };
    const engine = {
      speaking: false,
      pending: false,
      getVoices: () => voices,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      speak(utterance: FakeUtterance) {
        state.spoken.push(utterance.text);
        state.current = utterance;
        engine.speaking = true;
        setTimeout(() => utterance.onstart?.({}), 10);
      },
      cancel() {
        const cut = state.current;
        state.current = null;
        engine.speaking = false;
        // As some engines do: the cancelled utterance reports an error.
        if (cut) setTimeout(() => cut.onerror?.({ error: 'interrupted' }), 0);
      },
      pause() {
        state.current?.onpause?.({});
      },
      resume() {
        state.current?.onresume?.({});
      },
    };
    const scope = window as unknown as Record<string, unknown>;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: engine });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      writable: true,
      value: FakeUtterance,
    });
    scope.fakeSpeech = {
      spoken: () => state.spoken,
      end: () => {
        const done = state.current;
        state.current = null;
        engine.speaking = false;
        done?.onend?.({});
      },
    };
  });
  const watch = watchPage(page);
  await openSample(page);
  await expect(page.locator('[data-sentence]')).toHaveCount(3, { timeout: 30_000 });

  const voice = page.getByRole('combobox', { name: 'Voice' });
  await expect(voice.locator('option')).toHaveText(['Local Voice (en-US)']);

  const spoken = () =>
    page.evaluate(() =>
      (window as unknown as { fakeSpeech: { spoken: () => string[] } }).fakeSpeech.spoken(),
    );
  const end = () =>
    page.evaluate(() =>
      (window as unknown as { fakeSpeech: { end: () => void } }).fakeSpeech.end(),
    );

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByText('Reading page 1, sentence 1 of 3.')).toBeVisible();
  await expect(page.locator('[aria-current="true"]')).toHaveText(SENTENCES[0] ?? '');
  expect(await spoken()).toEqual([SENTENCES[0]]);

  await end();
  await expect(page.getByText('Reading page 1, sentence 2 of 3.')).toBeVisible();
  await expect(page.locator('[aria-current="true"]')).toHaveText(SENTENCES[1] ?? '');

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Paused on page 1, sentence 2 of 3.')).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByText('Reading page 1, sentence 2 of 3.')).toBeVisible();

  await page.getByRole('button', { name: 'Next sentence' }).click();
  await expect(page.getByText('Reading page 1, sentence 3 of 3.')).toBeVisible();
  expect(await spoken()).toEqual(SENTENCES);
  await end();
  await expect(page.getByText('Finished: the whole document has been read.').first()).toBeVisible();
  watch.assertClean();
});
