import { expect, type JSHandle, type Locator, type Page } from '@playwright/test';
import { appReady } from './support';

export { appReady };

/*
 * Giving the site files the way a person does, as far as a test can: a real
 * drop and a real paste cannot be automated, so the events are built in the
 * page with real File objects in them, which is everything the site reads.
 */

export type TestFile = { name: string; mimeType: string; buffer: Buffer };

export const textFile = (name: string, text: string, mimeType = ''): TestFile => ({
  name,
  mimeType,
  buffer: Buffer.from(text),
});

export async function transferOf(
  page: Page,
  files: readonly TestFile[],
): Promise<JSHandle<DataTransfer>> {
  return page.evaluateHandle(
    (entries) => {
      const transfer = new DataTransfer();
      for (const entry of entries) {
        const bytes = Uint8Array.from(atob(entry.base64), (char) => char.charCodeAt(0));
        transfer.items.add(new File([bytes], entry.name, { type: entry.type }));
      }
      return transfer;
    },
    files.map((file) => ({
      name: file.name,
      type: file.mimeType,
      base64: file.buffer.toString('base64'),
    })),
  );
}

/** Drags files over an element and drops them there. */
export async function dropOn(
  page: Page,
  selector: string,
  files: readonly TestFile[],
): Promise<void> {
  await appReady(page);
  const dataTransfer = await transferOf(page, files);
  await page.dispatchEvent(selector, 'dragover', { dataTransfer });
  await page.dispatchEvent(selector, 'drop', { dataTransfer });
  await dataTransfer.dispose();
}

/** Drops a transfer built earlier, so that building it is not part of what a test times. */
export async function dropTransfer(
  page: Page,
  selector: string,
  dataTransfer: JSHandle<DataTransfer>,
): Promise<void> {
  await appReady(page);
  await page.dispatchEvent(selector, 'dragover', { dataTransfer });
  await page.dispatchEvent(selector, 'drop', { dataTransfer });
}

/** Starts a drag over an element without dropping, to look at what the page shows. */
export async function dragOver(
  page: Page,
  selector: string,
  files: readonly TestFile[],
): Promise<void> {
  await appReady(page);
  const dataTransfer = await transferOf(page, files);
  await page.dispatchEvent(selector, 'dragover', { dataTransfer });
  await dataTransfer.dispose();
}

/** Pastes files with the focus wherever it is, as Ctrl+V with files on the clipboard does. */
export async function pasteFiles(page: Page, files: readonly TestFile[]): Promise<void> {
  await appReady(page);
  const dataTransfer = await transferOf(page, files);
  await page.evaluate((clipboardData) => {
    const target = document.activeElement ?? document.body;
    const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
    // Firefox gives a scripted paste event an empty clipboard of its own.
    if (event.clipboardData !== clipboardData) {
      Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    }
    target.dispatchEvent(event);
  }, dataTransfer);
  await dataTransfer.dispose();
}

/** Pastes text with the focus wherever it is. Returns whether the page took the paste for itself. */
export async function pasteText(page: Page, text: string): Promise<boolean> {
  await appReady(page);
  return page.evaluate((pasted) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', pasted);
    const target = document.activeElement ?? document.body;
    const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
    if (event.clipboardData?.getData('text/plain') !== pasted) {
      Object.defineProperty(event, 'clipboardData', { value: clipboardData });
    }
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }, text);
}

/**
 * The launcher, once it is open: a dialog on every page but the home page,
 * where it is a region of the page under the hero. Named by its question in
 * both: `expectNamed` holds it to that.
 */
export function launcher(page: Page): Locator {
  return page.locator('[data-launcher]');
}

/** The launcher as a dialog, by role and name: what assistive technology is given. */
export function launcherDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: /^(What do you want to do with|Open a file)/ });
}

/** The launcher answering in the home page, by role and name. */
export function launcherRegion(page: Page): Locator {
  return page.getByRole('region', { name: /^(What do you want to do with|Open a file)/ });
}

/** The suggestions, in order, as "Action (Tool title)". */
export async function suggestions(page: Page): Promise<string[]> {
  const rows = launcher(page).locator('[data-suggestion]');
  await expect(rows.first()).toBeVisible();
  const count = await rows.count();
  const out: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const lines = rows.nth(index).locator('span > span.block');
    const action = (await lines.nth(0).textContent())?.trim() ?? '';
    // The second line is the tool's title, then the reason it is suggested.
    const title = ((await lines.nth(1).textContent()) ?? '').split(' · ')[0]?.trim() ?? '';
    out.push(`${action} (${title})`);
  }
  return out;
}

/**
 * Opens the launcher by choosing files in the picker: as a dialog, on a page
 * that is not the home page, unless a test asks for another.
 */
export async function openWith(
  page: Page,
  files: readonly TestFile[],
  path = '/about/',
): Promise<void> {
  await page.goto(path);
  await chooseFiles(page, files);
  await expect(launcher(page)).toBeVisible();
}

/** Chooses files through the page's "Open a file" button, as the picker would return them. */
export async function chooseFiles(page: Page, files: readonly TestFile[]): Promise<void> {
  await appReady(page);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open a file' }).first().click(),
  ]);
  await chooser.setFiles([...files]);
}

/*
 * Which tools are suggested, and in what order, changes whenever a tool is
 * added. A test that needs one particular tool finds it by its title; a test
 * of a position (the first suggestion, a number key) asks which tool is there.
 */

/** The id of the tool a row of the launcher leads to. */
export async function toolOf(row: Locator): Promise<string> {
  const href = (await row.getAttribute('href')) ?? '';
  return href.replace(/#.*$/, '').replace(/^\/|\/$/g, '');
}

/** The suggestion that leads to a tool, wherever among the suggestions it is. */
export function suggestionFor(page: Page, toolId: string): Locator {
  return launcher(page).locator(`[data-suggestion][href^="/${toolId}/#"]`);
}

/** Narrows the launcher to one tool by typing its title; returns its row (both of its links). */
export async function findTool(page: Page, title: string): Promise<Locator> {
  await launcher(page).getByRole('searchbox', { name: 'Filter tools for these files' }).fill(title);
  const row = launcher(page)
    .locator('[data-found] li')
    .filter({
      has: page.getByRole('link', { name: `Open ${title} in a new tab`, exact: true }),
    });
  await expect(row).toHaveCount(1);
  return row;
}
