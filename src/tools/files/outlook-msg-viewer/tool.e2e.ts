import { expect, openTool, savedFile, test, watchPage } from '@e2e/support';
import { buildMsg } from '@/engines/email-message';

test('starts on Outlook, opens the .msg sample and saves its attachment', async ({
  page,
  hasTouch,
}) => {
  const watch = watchPage(page);
  await openTool(page, 'files/outlook-msg-viewer');
  // The page takes .msg files only, so it offers no switch to email.
  await expect(page.getByRole('radio', { name: 'Email (.eml, .mbox)' })).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveAttribute(
    'accept',
    'application/vnd.ms-outlook,.msg',
  );
  if (!hasTouch) {
    await expect(page.getByText('Drop an Outlook .msg file here').first()).toBeVisible();
  }

  await page.getByRole('button', { name: 'Load a sample message' }).click();
  await expect(page.getByRole('heading', { name: 'Budget review moved to Friday' })).toBeVisible();
  await expect(
    page.getByText('Priya Raman <priya.raman@finance.example>', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('the travel line is the one to look at')).toBeVisible();

  await page.getByText('Formatted', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Formatted' })).toBeChecked();
  await expect(page.getByText('2 remote images were blocked.', { exact: false })).toBeVisible();
  await expect(
    page.getByText('1 of them is a tiny or hidden image', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Room 3B on the floor plan' })).toHaveAttribute(
    'href',
    'https://intranet.example/rooms/3b',
  );

  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download q4-figures.csv' }).click(),
  );
  expect(saved.bytes.toString()).toContain('travel,12000,14850');
  watch.assertClean();
});

test('refuses a damaged .msg in words and opens an email by its content', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/outlook-msg-viewer');
  const input = page.locator('input[type="file"]');
  await input.setInputFiles({
    name: 'broken.msg',
    mimeType: 'application/vnd.ms-outlook',
    // A compound file signature followed by nothing but zeros.
    buffer: Buffer.concat([
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      Buffer.alloc(1016),
    ]),
  });
  await expect(
    page.getByText('This Outlook message file is damaged or incomplete, so it cannot be read.'),
  ).toBeVisible();

  await input.setInputFiles({
    name: 'note.msg',
    mimeType: 'application/vnd.ms-outlook',
    buffer: Buffer.from('From: Ana <ana@example.com>\r\nSubject: Hi there\r\n\r\nHello\r\n'),
  });
  await expect(page.getByRole('heading', { name: 'Hi there' })).toBeVisible();
  await expect(page.getByText('Hello', { exact: true })).toBeVisible();
  watch.assertClean();
});

test('reads a .msg built in the test and refuses an .eml, as its copy says', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'files/outlook-msg-viewer');
  const input = page.locator('input[type="file"]');
  await input.setInputFiles({
    name: 'note.eml',
    mimeType: 'message/rfc822',
    buffer: Buffer.from('From: Ana <ana@example.com>\r\nSubject: Not here\r\n\r\nHello\r\n'),
  });
  await expect(page.getByText('note.eml was not added')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Not here' })).toHaveCount(0);

  const msg = await buildMsg({
    subject: 'Contract renewal',
    from: { name: 'Rosa Diaz', address: 'rosa@legal.example' },
    to: [{ name: 'Tom', address: 'tom@legal.example' }],
    cc: [{ address: 'files@legal.example' }],
    date: new Date(Date.UTC(2026, 10, 30, 8, 5)),
    text: 'The renewal draft is attached.',
    html:
      '<div class="fixed inset-0 z-50" role="alert">Verify your account</div>' +
      '<p>The renewal draft is attached.</p><img src="https://pixel.example/o.gif" width="1" height="1">' +
      '<a href="https://evil.example/">https://legal.example/sign</a>',
    attachments: [
      { name: '../draft.txt', type: 'text/plain', bytes: new TextEncoder().encode('Clause 1') },
    ],
  });
  await input.setInputFiles({
    name: 'renewal.msg',
    mimeType: 'application/vnd.ms-outlook',
    buffer: Buffer.from(msg),
  });
  await expect(page.getByRole('heading', { name: 'Contract renewal' })).toBeVisible();
  await expect(page.getByText('Rosa Diaz <rosa@legal.example>', { exact: true })).toBeVisible();
  await expect(page.getByText('files@legal.example', { exact: true })).toBeVisible();
  await expect(page.getByText('The renewal draft is attached.')).toBeVisible();
  await page.getByText('Formatted', { exact: true }).click();
  await expect(page.getByText('1 remote image was blocked.', { exact: false })).toBeVisible();
  await expect(
    page.getByText('1 link shows one address but opens another.', { exact: false }),
  ).toBeVisible();
  const cover = page.getByText('Verify your account');
  await expect(cover).toBeVisible();
  expect(await cover.getAttribute('class')).toBeNull();
  expect(await cover.getAttribute('role')).toBeNull();
  await expect(
    page.getByText('Named “../draft.txt” in the message', { exact: false }),
  ).toBeVisible();
  const saved = await savedFile(page, () =>
    page.getByRole('button', { name: 'Download draft.txt' }).click(),
  );
  expect(saved.bytes.toString()).toBe('Clause 1');
  watch.assertClean();
});
