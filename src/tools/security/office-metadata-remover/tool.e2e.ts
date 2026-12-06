import { expect, makeZip, openTool, savedFile, test, unzip, watchPage } from '@e2e/support';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function report(): Buffer {
  return makeZip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types/>',
    'docProps/core.xml':
      '<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="c" xmlns:dc="d"><dc:creator>Jane Roe</dc:creator><cp:revision>7</cp:revision></cp:coreProperties>',
    'docProps/app.xml':
      '<?xml version="1.0" encoding="UTF-8"?><Properties><Company>Acme Ltd</Company><Pages>1</Pages></Properties>',
    'word/document.xml':
      '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="w"><w:body><w:ins w:id="1" w:author="Jane Roe"><w:r><w:t>Hello</w:t></w:r></w:ins></w:body></w:document>',
  });
}

test('shows what a document holds and removes it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/office-metadata-remover');
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'report.docx', mimeType: DOCX, buffer: report() });
  await expect(page.getByText(/author “Jane Roe”/)).toBeVisible();
  await page.getByRole('button', { name: 'Remove metadata', exact: true }).click();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Save report.docx', exact: true }).click(),
  );
  const files = unzip(saved.bytes);
  expect(files['docProps/core.xml']).not.toContain('Jane');
  expect(files['docProps/app.xml']).not.toContain('Acme');
  expect(files['docProps/app.xml']).toContain('<Pages>1</Pages>');
  expect(files['word/document.xml']).toContain('w:author="Author 1"');
  expect(files['word/document.xml']).toContain('<w:t>Hello</w:t>');
  watch.assertClean();
});

test('explains, in words, a file it cannot clean', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/office-metadata-remover');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'old.docx',
    mimeType: DOCX,
    buffer: Buffer.from([
      0xd0,
      0xcf,
      0x11,
      0xe0,
      0xa1,
      0xb1,
      0x1a,
      0xe1,
      ...new Array(504).fill(0),
    ]),
  });
  await expect(
    page.getByText(/password-protected or saved in the old Office/).first(),
  ).toBeVisible();
  watch.assertClean();
});
