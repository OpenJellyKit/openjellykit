import { expect, openTool, otherWayToSave, savedFile, test, watchPage } from '@e2e/support';

test('downloads a two-page print PDF', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'business/business-card-maker');
  // The picture is what Save saves; the print PDF is under the caret beside it.
  const file = await savedFile(page, async () =>
    (await otherWayToSave(page, 'Download print PDF')).click(),
  );
  const text = file.bytes.toString('latin1');
  expect(text.startsWith('%PDF-')).toBe(true);
  expect(text.match(/\/TrimBox/g)?.length).toBe(2);
  watch.assertClean();
});
