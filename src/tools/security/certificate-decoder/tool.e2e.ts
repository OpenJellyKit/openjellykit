import { expect, openTool, test, watchPage } from '@e2e/support';
import { s } from './strings';

/** The sample's first certificate as binary DER, as a .crt file holds it. */
function sampleLeafDer(): Buffer {
  const body = s.sample.split('-----END CERTIFICATE-----')[0] ?? '';
  return Buffer.from(body.replace('-----BEGIN CERTIFICATE-----', '').replace(/\s+/g, ''), 'base64');
}

test('decodes the sample chain in order, with the trust caveat', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/certificate-decoder');
  await page.getByRole('button', { name: 'Load sample input' }).click();
  await expect(page.getByText('Certificate 1 of 2: www.example.com')).toBeVisible();
  await expect(page.getByText('Certificate 2 of 2: Example Internal CA')).toBeVisible();
  await expect(page.getByText(s.summaryMany(2, 0))).toBeVisible();
  await expect(page.getByText('api.example.com')).toBeVisible();
  await expect(page.getByText(s.selfSignedYes)).toBeVisible();
  await expect(page.getByText(s.trustNote)).toBeVisible();
  watch.assertClean();
});

test('reads a binary DER file', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/certificate-decoder');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'www.example.com.crt',
    mimeType: 'application/pkix-cert',
    buffer: sampleLeafDer(),
  });
  await expect(page.getByText('CN=www.example.com,O=Example Ltd,L=Wellington,C=NZ')).toBeVisible();
  await expect(page.getByText(s.selfSignedNo)).toBeVisible();
  watch.assertClean();
});

test('says plainly when the input is not a certificate', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'security/certificate-decoder');
  await page
    .getByRole('textbox', { name: 'Certificate' })
    .fill('-----BEGIN CERTIFICATE-----\nMIIB!!garbage\n-----END CERTIFICATE-----');
  // The page also holds the router's empty announcer, which has the alert role too.
  await expect(page.getByRole('alert').filter({ hasText: 'not valid Base64' })).toBeVisible();
  watch.assertClean();
});
