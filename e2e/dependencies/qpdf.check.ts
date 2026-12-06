// qpdf through its helper, as a tool will call it: the site's own worker loads
// the engine from /vendor/qpdf/. A PDF made with pdf-lib is encrypted with
// AES-256; pdf.js refuses it without the password, opens it with the password
// and finds the same text and the permissions that were set; decrypting gives
// back a file pdf-lib loads. A wrong password is refused in plain words, a
// cancelled job stops, and jobs started together all finish.
export const runsIn = ['browser'] as const;

// pdf.js's PermissionFlag values: what a reader is allowed without the owner password.
const MODIFY_CONTENTS = 0x08;
const MODIFY_ANNOTATIONS = 0x20;
const FILL_INTERACTIVE_FORMS = 0x100;
const COPY_FOR_ACCESSIBILITY = 0x200;
const ASSEMBLE = 0x400;

export const expected = {
  encryptedDiffers: true,
  progressReachedEnd: true,
  refusedWithoutPassword: 'This PDF is password protected.',
  textWithPassword: ['Quarterly figures 2026', 'Second page'],
  permissions: [
    MODIFY_CONTENTS,
    MODIFY_ANNOTATIONS,
    FILL_INTERACTIVE_FORMS,
    COPY_FOR_ACCESSIBILITY,
    ASSEMBLE,
  ],
  report: {
    encrypted: true,
    bits: 256,
    method: 'AESv3',
    userPasswordMatched: true,
    printing: 'none',
    copying: false,
  },
  decryptedPageCount: 2,
  decryptedIsPlain: true,
  wrongPassword: 'That password does not open this PDF.',
  cancelled: 'AbortError',
  together: [false, true, false],
};

export default async function check() {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const { check: checkJob, decrypt, encrypt, runQpdf } = await import('@/lib/vendor/qpdf');
  const { openPdf } = await import('@/lib/vendor/pdfjs');

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([400, 200]).drawText('Quarterly figures 2026', { x: 20, y: 100, size: 16, font });
  doc.addPage([400, 200]).drawText('Second page', { x: 20, y: 100, size: 16, font });
  const plain = await doc.save();

  const progress: number[] = [];
  const locked = await runQpdf({
    args: encrypt({
      userPassword: 'open sesame',
      ownerPassword: 'owner key',
      bits: 256,
      permissions: { printing: 'none', copying: false },
    }),
    input: plain,
    onProgress: (fraction) => progress.push(fraction),
  });

  let refusedWithoutPassword = '';
  try {
    await openPdf(locked.slice());
  } catch (error) {
    refusedWithoutPassword = (error as Error).message;
  }

  const opened = await openPdf(locked.slice(), { password: 'open sesame' });
  const textWithPassword: string[] = [];
  for (let number = 1; number <= opened.numPages; number += 1) {
    const content = await (await opened.getPage(number)).getTextContent();
    textWithPassword.push(
      content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join('')
        .trim(),
    );
  }
  const permissions = [...((await opened.getPermissions()) ?? [])].sort((a, b) => a - b);
  await opened.loadingTask.destroy();

  const report = await runQpdf({ args: checkJob(), input: locked, password: 'open sesame' });

  const unlocked = await runQpdf({ args: decrypt({ password: 'open sesame' }), input: locked });
  const decryptedPageCount = (await PDFDocument.load(unlocked)).getPageCount();
  const decryptedIsPlain = !(await runQpdf({ args: checkJob(), input: unlocked })).encrypted;

  let wrongPassword = '';
  try {
    await runQpdf({ args: decrypt({ password: 'nope' }), input: locked });
  } catch (error) {
    wrongPassword = (error as Error).message;
  }

  // Cancelled as soon as it starts: the worker is ended and the job rejects.
  const controller = new AbortController();
  const cancelledJob = runQpdf({
    args: decrypt({ password: 'open sesame' }),
    input: locked,
    signal: controller.signal,
  });
  controller.abort();
  const cancelled = await cancelledJob.then(
    () => 'finished',
    (error: unknown) => (error as Error).name,
  );

  // Started together, they run one at a time and all finish.
  const together = await Promise.all([
    runQpdf({ args: checkJob(), input: plain }),
    runQpdf({ args: checkJob(), input: locked, password: 'owner key' }),
    runQpdf({ args: checkJob(), input: unlocked }),
  ]);

  return {
    encryptedDiffers: locked.length !== plain.length,
    progressReachedEnd: progress.at(-1) === 1,
    refusedWithoutPassword,
    textWithPassword,
    permissions,
    report: {
      encrypted: report.encrypted,
      bits: report.bits,
      method: report.method,
      userPasswordMatched: report.userPasswordMatched,
      printing: report.permissions.printing,
      copying: report.permissions.copying,
    },
    decryptedPageCount,
    decryptedIsPlain,
    wrongPassword,
    cancelled,
    together: together.map((result) => result.encrypted),
  };
}
