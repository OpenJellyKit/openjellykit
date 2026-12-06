// Outlook .msg files. The file is made here with the package's own compound
// file writer: a root storage holding the subject, sender and body as Unicode
// property streams, named as [MS-OXMSG] specifies.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  subject: 'Quarterly figures',
  senderName: 'Ana Example',
  body: 'See the attached table.',
  notMsg: true,
};

const utf16 = (text: string) => {
  const bytes: number[] = [];
  for (const unit of text.split('').map((char) => char.charCodeAt(0))) {
    bytes.push(unit & 0xff, unit >> 8);
  }
  return bytes;
};

export default async function check() {
  const { burn } = await import('@kenjiuno/msgreader/lib/Burner');
  // CommonJS marked as an ES module: Vitest's `default` is the class, a
  // bundler that follows Node's rules gives the module object. Accept both.
  const { default: loaded } = await import('@kenjiuno/msgreader');
  const MsgReader = (loaded as unknown as { default?: typeof loaded }).default ?? loaded;
  const streams = {
    __substg1_0_0037001F: utf16('Quarterly figures'), // PidTagSubject
    __substg1_0_0C1A001F: utf16('Ana Example'), // PidTagSenderName
    __substg1_0_1000001F: utf16('See the attached table.'), // PidTagBody
  };
  const documents = Object.entries(streams).map(([name, bytes]) => ({
    name: name.replace('1_0', '1.0'),
    type: 2, // DOCUMENT
    length: bytes.length,
    binaryProvider: () => bytes,
  }));
  const file = burn([
    { name: 'Root Entry', type: 5, length: 0, children: documents.map((_, index) => index + 1) },
    ...documents,
  ]);
  const data = new MsgReader(
    new DataView(file.buffer, file.byteOffset, file.byteLength),
  ).getFileData();

  let notMsg = false;
  try {
    const garbage = new MsgReader(new TextEncoder().encode('not an Outlook message').buffer);
    notMsg = Boolean(garbage.getFileData().error);
  } catch {
    notMsg = true;
  }
  return {
    subject: data.subject,
    senderName: data.senderName,
    body: data.body,
    notMsg,
  };
}
