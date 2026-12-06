// Internationalised domain names, with the RFC 3492 sample strings. The deep
// path matters: a bare 'punycode' is Node's own deprecated module in Node.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  ascii: ['xn--mnchen-3ya.de', 'xn--fiqs8s.example', 'example.com'],
  unicode: ['münchen.de', '中国.example'],
  raw: 'egbpdaj6bu4bxfgehfvwxn',
};

export default async function check() {
  const { default: punycode } = await import('punycode/punycode.js');
  return {
    ascii: ['münchen.de', '中国.example', 'example.com'].map((domain) => punycode.toASCII(domain)),
    unicode: ['xn--mnchen-3ya.de', 'xn--fiqs8s.example'].map((domain) =>
      punycode.toUnicode(domain),
    ),
    // RFC 3492, section 7.1, sample (A): Arabic (Egyptian).
    raw: punycode.encode('ليهمابتكلموشعربي؟'),
  };
}
