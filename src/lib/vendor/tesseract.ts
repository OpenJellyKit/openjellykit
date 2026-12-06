/**
 * Tesseract OCR (text recognition), self-hosted with the English model.
 *
 *   const ocr = await createOcrWorker({ onProgress: (f, label) => progress(f, label) });
 *   const { data } = await ocr.recognize(file);
 *   await ocr.terminate();
 *
 * Only English ships with the site. Other languages would need their model
 * added to scripts/copy-vendor.mjs.
 */
import type { Worker as OcrWorker } from 'tesseract.js';
import { ToolError } from '../errors';
import { ENGINE_DOWNLOAD_MB, engineUnavailable } from './engine-size';
import { absoluteVendorUrl, vendorUrls } from './urls';
import { s } from '@/strings/vendor/tesseract';

export type { OcrWorker };

const STAGES: Record<string, string> = {
  'loading tesseract core': s.loadingTextRecognitionEngine,
  'initializing tesseract': s.startingTextRecognitionEngine,
  'loading language traineddata': s.loadingEnglishLanguageModel,
  'initializing api': s.preparing,
  'recognizing text': s.readingText,
};

export async function createOcrWorker(
  options: { onProgress?: (fraction: number, label: string) => void } = {},
): Promise<OcrWorker> {
  try {
    const { createWorker } = await import('tesseract.js');
    return await createWorker('eng', 1, {
      workerPath: absoluteVendorUrl(vendorUrls.tesseract.worker),
      corePath: absoluteVendorUrl(vendorUrls.tesseract.core),
      langPath: absoluteVendorUrl(vendorUrls.tesseract.lang),
      // Load the worker script directly rather than through a blob shim.
      workerBlobURL: false,
      gzip: true,
      logger: (message: { status: string; progress: number }) => {
        options.onProgress?.(message.progress, STAGES[message.status] ?? s.working);
      },
    });
  } catch (cause) {
    // With no connection the engine was simply never downloaded: say that, not "this browser".
    throw engineUnavailable(
      s.offlineFirstRun(ENGINE_DOWNLOAD_MB.tesseract),
      () => new ToolError(s.theTextRecognitionEngine, { cause }),
      cause,
    );
  }
}
