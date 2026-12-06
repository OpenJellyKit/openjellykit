import { PDFDocument, PDFName, PDFNumber, PDFString, StandardFonts } from 'pdf-lib';
import { expect, openTool, test, watchPage } from '@e2e/support';

type Page = Parameters<typeof openTool>[0];

async function untaggedPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([300, 300]).drawText('Hello', { font, x: 20, y: 200 });
  return Buffer.from(await pdf.save());
}

/** Tagged, with a language and a title, a heading and a figure that lacks alternative text. */
async function taggedPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const { context } = pdf;
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([300, 300]);
  const image = context.register(
    context.stream(new Uint8Array([0]), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 1,
      Height: 1,
      BitsPerComponent: 8,
      ColorSpace: 'DeviceGray',
    } as never),
  );
  page.node.setFontDictionary(PDFName.of('F1'), font.ref);
  page.node.setXObject(PDFName.of('Im1'), image);
  page.node.set(
    PDFName.of('Contents'),
    context.register(
      context.stream(
        '/H1 <</MCID 0>> BDC BT /F1 18 Tf 20 260 Td (Results) Tj ET EMC ' +
          '/Figure <</MCID 1>> BDC q 50 0 0 50 20 150 cm /Im1 Do Q EMC',
      ),
    ),
  );
  const element = (type: string, mcid: number) => {
    const dict = context.obj({ Type: 'StructElem' });
    dict.set(PDFName.of('S'), PDFName.of(type));
    dict.set(PDFName.of('Pg'), page.ref);
    dict.set(PDFName.of('K'), PDFNumber.of(mcid));
    return context.register(dict);
  };
  const root = context.obj({ Type: 'StructTreeRoot' });
  root.set(PDFName.of('K'), context.obj([element('H1', 0), element('Figure', 1)]));
  root.set(PDFName.of('ParentTree'), context.obj({ Nums: [] }));
  pdf.catalog.set(PDFName.of('StructTreeRoot'), context.register(root));
  pdf.catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
  pdf.catalog.set(PDFName.of('Lang'), PDFString.of('en'));
  pdf.catalog.set(PDFName.of('ViewerPreferences'), context.obj({ DisplayDocTitle: true }));
  pdf.setTitle('Results');
  return Buffer.from(await pdf.save());
}

async function check(page: Page, name: string, buffer: Buffer) {
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: 'application/pdf', buffer });
}

test('fails an untagged PDF on tags and language', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-accessibility-checker');
  await check(page, 'untagged.pdf', await untaggedPdf());
  await expect(
    page.getByText('Quick check: 8 failed, 3 could not be checked, 5 passed.').first(),
  ).toBeVisible();
  await expect(
    page.getByText(
      '✗ Fail: The document is not tagged: it is not marked as tagged and has no structure tree.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText('✗ Fail: No document language is set.', { exact: true }),
  ).toBeVisible();
  watch.assertClean();
});

test('passes the tags of a tagged PDF and finds a figure without alternative text', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'pdf/pdf-accessibility-checker');
  await check(page, 'tagged.pdf', await taggedPdf());
  await expect(
    page.getByText('Quick check: 3 failed, 0 could not be checked, 13 passed.').first(),
  ).toBeVisible();
  await expect(
    page.getByText(
      '✓ Pass: The document is marked as tagged and its structure tree has 2 elements.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText('✗ Fail: 1 of 1 figure has no alternative text (page 1).', { exact: true }),
  ).toBeVisible();
  watch.assertClean();
});
