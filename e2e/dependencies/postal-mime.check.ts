// Parsing an RFC 5322 message with an encoded subject and an attachment.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  subject: 'Grüße',
  from: { address: 'ana@example.com', name: 'Ana' },
  to: ['bo@example.org'],
  text: 'Hello there.',
  attachments: [['note.txt', 'text/plain', 'Attached']],
};

const MESSAGE = [
  'From: Ana <ana@example.com>',
  'To: bo@example.org',
  'Subject: =?UTF-8?B?R3LDvMOfZQ==?=',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="b1"',
  '',
  '--b1',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Hello there.',
  '--b1',
  'Content-Type: text/plain; name="note.txt"',
  'Content-Disposition: attachment; filename="note.txt"',
  'Content-Transfer-Encoding: base64',
  '',
  'QXR0YWNoZWQ=',
  '--b1--',
  '',
].join('\r\n');

export default async function check() {
  const { default: PostalMime } = await import('postal-mime');
  const email = await PostalMime.parse(MESSAGE, { attachmentEncoding: 'arraybuffer' });
  return {
    subject: email.subject,
    from: email.from,
    to: email.to?.map((address) => address.address),
    text: email.text,
    attachments: email.attachments.map((file) => [
      file.filename,
      file.mimeType,
      new TextDecoder().decode(file.content as ArrayBuffer),
    ]),
  };
}
