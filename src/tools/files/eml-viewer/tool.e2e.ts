import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { buildMsg } from '@/engines/email-message';

const hostile = [
  'From: Promo <promo@shop.example>',
  'To: you@example.com',
  'Subject: =?UTF-8?Q?Your_order_=E2=9C=93?=',
  'Date: Mon, 7 Dec 2026 10:00:00 +0000',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="m"',
  '',
  '--m',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<html><head><link rel="stylesheet" href="https://css.shop.example/a.css"><style>@import url(https://css.shop.example/b.css);</style></head>',
  '<body background="https://img.shop.example/bg.jpg"><img src="https://img.shop.example/hero.jpg" alt="Big sale">',
  '<img src="/relative/pixel.gif" width="1" height="1"><img srcset="https://img.shop.example/2x.png 2x">',
  '<p style="background:url(https://img.shop.example/p.png)">Your order shipped.</p>',
  '<a href="https://evil.example/login">https://bank.example.com/login</a>',
  '<script>document.title="pwned"</script><iframe src="https://frame.shop.example"></iframe>',
  '</body></html>',
  '--m',
  'Content-Type: text/plain',
  'Content-Disposition: attachment; filename="../../etc/notes.txt"',
  '',
  'first',
  '--m',
  'Content-Type: text/plain',
  'Content-Disposition: attachment; filename="__proto__"',
  '',
  'second',
  '--m--',
  '',
].join('\r\n');

/** HTML that tries to cover the page with the site's own classes, a dialog and a wide table. */
const takeover = [
  'From: IT desk <it@corp.example>',
  'To: you@example.com',
  'Subject: Session check',
  'MIME-Version: 1.0',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<div class="fixed inset-0 z-50 bg-surface" id="main-content" tabindex="1" role="alert" aria-live="assertive">Your session expired. Sign in again.</div>',
  '<p class="sr-only" ROLE="status">Hidden words</p>',
  '<table width="3000"><tr><td>A very wide table cell</td></tr></table>',
  '<a href="https://evil.example/login" class="fixed top-0 left-0 z-50">https://bank.example.com/login</a>',
  '<dialog open>Enter your password below</dialog>',
].join('\r\n');

const mailbox = [
  'From ana@example.com Tue Nov  3 08:12:44 2026',
  'From: Ana Lima <ana@example.com>',
  'Subject: Invoice 1042',
  'Date: Tue, 3 Nov 2026 09:12:44 +0100',
  '',
  'Please find it attached.',
  '',
  'From bo@example.org Wed Nov  4 10:00:00 2026',
  'From: Bo <bo@example.org>',
  'Subject: Lunch?',
  'Date: Wed, 4 Nov 2026 10:00:00 +0000',
  '',
  'Noodles at one?',
  '',
].join('\n');

test('opens the sample, blocks its remote images and saves its attachment', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/eml-viewer');
  await page.getByRole('button', { name: 'Load a sample message' }).click();
  await expect(
    page.getByRole('heading', { name: 'Site visit on Thursday – agenda and parking' }),
  ).toBeVisible();
  await expect(page.getByText('Mira Okafor <mira@studio.example>', { exact: true })).toBeVisible();
  await expect(page.getByText('we meet at the north gate at 9:30')).toBeVisible();

  await page.getByText('Formatted', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Formatted' })).toBeChecked();
  await expect(page.getByText('2 remote images were blocked.', { exact: false })).toBeVisible();
  await expect(
    page.getByText('1 of them is a tiny or hidden image', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Directions to the site' })).toHaveAttribute(
    'href',
    'https://studio.example/visit',
  );

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download agenda.txt' }).click(),
  );
  expect(saved.bytes.toString()).toContain('09:30  Meet at the north gate');
  watch.assertClean();
});

test('neutralises a hostile message and offers safe names', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/eml-viewer');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'order.eml',
    mimeType: 'message/rfc822',
    buffer: Buffer.from(hostile),
  });
  await expect(page.getByRole('heading', { name: 'Your order ✓' })).toBeVisible();
  await expect(page.getByText('Your order shipped.')).toBeVisible();
  await expect(page.getByText('4 remote images were blocked.', { exact: false })).toBeVisible();
  await expect(page.getByText('Big sale')).toBeVisible();
  expect(await page.title()).not.toBe('pwned');

  // The deceptive link is called out above the message, and the list is open to show it.
  await expect(
    page.getByText('1 link shows one address but opens another.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByText('Warning: the text shows a different address')).toBeVisible();
  await expect(page.getByText('https://evil.example/login', { exact: true })).toBeVisible();

  await expect(page.getByText('notes.txt', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Named “../../etc/notes.txt” in the message', { exact: false }),
  ).toBeVisible();
  await expect(page.getByText('___proto__', { exact: true })).toBeVisible();
  const zip = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download all as ZIP' }).click(),
  );
  expect(zip.savedAs).toBe('order-attachments.zip');
  expect(zip.bytes.subarray(0, 2).toString()).toBe('PK');
  watch.assertClean();
});

test('keeps a hostile message inside its box: no site styles, ids, focus or announcements', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'files/eml-viewer');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'session.eml',
    mimeType: 'message/rfc822',
    buffer: Buffer.from(takeover),
  });
  await expect(page.getByRole('heading', { name: 'Session check' })).toBeVisible();
  const cover = page.getByText('Your session expired. Sign in again.');
  await expect(cover).toBeVisible();
  await expect(page.getByText('Enter your password below')).toBeVisible();
  await expect(page.getByText('Hidden words')).toBeVisible();

  const body = page.locator('div', { has: cover }).last();
  for (const element of await body.locator('*').all()) {
    for (const name of ['class', 'id', 'tabindex', 'role', 'aria-live'])
      expect(await element.getAttribute(name)).toBeNull();
  }
  expect(await page.locator('#main-content').count()).toBeLessThanOrEqual(1);

  // The site's own controls are still the ones under the pointer, above and below the message.
  const hitAt = async (target: ReturnType<typeof page.locator>) => {
    const box = await target.boundingBox();
    expect(box).not.toBeNull();
    return page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest('button, summary')?.textContent ?? null,
      { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 },
    );
  };
  expect(await hitAt(page.getByRole('button', { name: 'Close file' }))).toBe('Close file');
  const links = page.locator('summary', { hasText: 'Links (1)' });
  await links.scrollIntoViewIfNeeded();
  expect(await hitAt(links)).toBe('Links (1)');

  // A wide message scrolls inside its box; the page does not widen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  watch.assertClean();
});

test('lists a mailbox and opens a message from it', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/eml-viewer');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'archive.mbox',
    mimeType: 'application/mbox',
    buffer: Buffer.from(mailbox),
  });
  await expect(page.getByText('The mailbox holds 2 messages.').first()).toBeVisible();
  await page.getByRole('button', { name: 'Open message: Lunch?' }).click();
  await expect(page.getByRole('heading', { name: 'Lunch?' })).toBeVisible();
  await expect(page.getByText('Noodles at one?')).toBeVisible();

  await page.getByRole('textbox', { name: 'Filter by sender or subject' }).fill('invoice');
  await expect(page.getByRole('button', { name: 'Open message: Lunch?' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open message: Invoice 1042' })).toBeVisible();
  watch.assertClean();
});

test('refuses a file that is not an email, in words', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/eml-viewer');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'notes.eml',
    mimeType: 'message/rfc822',
    buffer: Buffer.from('Just a shopping list:\n- eggs\n- milk\n'),
  });
  await expect(page.getByText('That is not an email file.')).toBeVisible();
  watch.assertClean();
});

test('opens an Outlook .msg dropped on the email page, with its HTML made safe', async ({
  page,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'files/eml-viewer');
  // The page starts on email and draws no switch: the file's content decides how it is read.
  await expect(page.getByRole('radio', { name: 'Outlook (.msg)' })).toHaveCount(0);
  const msg = await buildMsg({
    subject: 'Quarter close',
    from: { name: 'Lee', address: 'lee@corp.example' },
    to: [{ name: 'Kim', address: 'kim@corp.example' }],
    html: takeover.split('\r\n\r\n')[1],
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: 'close.msg',
    mimeType: 'application/vnd.ms-outlook',
    buffer: Buffer.from(msg),
  });
  await expect(page.getByRole('heading', { name: 'Quarter close' })).toBeVisible();
  await expect(page.getByText('Lee <lee@corp.example>', { exact: true })).toBeVisible();
  const cover = page.getByText('Your session expired. Sign in again.');
  await expect(cover).toBeVisible();
  expect(await cover.getAttribute('class')).toBeNull();
  await expect(
    page.getByText('1 link shows one address but opens another.', { exact: false }),
  ).toBeVisible();
  const close = await page.getByRole('button', { name: 'Close file' }).boundingBox();
  expect(
    await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.textContent ?? null,
      {
        x: (close?.x ?? 0) + (close?.width ?? 0) / 2,
        y: (close?.y ?? 0) + (close?.height ?? 0) / 2,
      },
    ),
  ).toBe('Close file');
  watch.assertClean();
});
