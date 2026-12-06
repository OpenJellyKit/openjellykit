// ZIP with AES-256 encryption, which fflate does not do: write two entries,
// one encrypted, and read them back, with the wrong password refused.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  names: ['plain.txt', 'secret.txt'],
  encrypted: [false, true],
  plain: 'Hello',
  secret: 'Top secret',
  wrongPassword: true,
};

// Firefox also reports the refused password on the console, from the stream
// zip.js reads through; the promise is rejected all the same.
export const consoleErrors = [/Invalid password/];

export default async function check() {
  const { BlobReader, BlobWriter, TextReader, TextWriter, ZipReader, ZipWriter } =
    await import('@zip.js/zip.js');
  const writer = new ZipWriter(new BlobWriter('application/zip'));
  await writer.add('plain.txt', new TextReader('Hello'));
  await writer.add('secret.txt', new TextReader('Top secret'), {
    password: 'correct horse',
    encryptionStrength: 3,
  });
  const zip = await writer.close();

  const reader = new ZipReader(new BlobReader(zip));
  const entries = await reader.getEntries();
  const [plainEntry, secretEntry] = entries;
  if (!plainEntry || plainEntry.directory || !secretEntry || secretEntry.directory)
    throw new Error('entries missing');
  const plain = await plainEntry.getData(new TextWriter());
  const secret = await secretEntry.getData(new TextWriter(), { password: 'correct horse' });
  let wrongPassword = false;
  try {
    await secretEntry.getData(new TextWriter(), { password: 'wrong' });
  } catch {
    wrongPassword = true;
  }
  await reader.close();
  return {
    names: entries.map((entry) => entry.filename),
    encrypted: entries.map((entry) => entry.encrypted),
    plain,
    secret,
    wrongPassword,
  };
}
