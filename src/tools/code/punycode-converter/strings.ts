import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/punycode-converter', {
  direction: 'Convert',
  toPunycode: 'To Punycode (xn--)',
  toUnicode: 'To Unicode',
  inputLabel: 'Domain names',
  inputPlaceholder:
    'One domain name per line. A web address or an e-mail address works too: only its host changes.',
  outputLabel: 'Result',
  sample: 'münchen.de\nhttps://www.bücher.example/katalog?q=1\nanna@例え.テスト\nПРИМЕР.рф.\ni❤.ws',
  summary: (converted: number, unchanged: number) =>
    `${pluralize(converted, 'line')} converted, ${pluralize(unchanged, 'line')} already in that form.`,
  andMore: (count: number) => `…and ${pluralize(count, 'more problem')}.`,
  invalidPunycode: (line: number, label: string) =>
    `Line ${line}: “${label}” is not valid Punycode, so the line was left as it was.`,
  notInternational: (line: number, label: string) =>
    `Line ${line}: “${label}” decodes to plain ASCII, which an xn-- label may not hold, so the line was left as it was.`,
  notALabel: (line: number, label: string) =>
    `Line ${line}: “${label}” decodes to characters a domain name cannot hold, so the line was left as it was.`,
  badCharacter: (line: number, char: string) =>
    `Line ${line}: “${char}” cannot appear in a domain name, so the line was left as it was.`,
  emptyLabel: (line: number) =>
    `Line ${line}: the name has an empty label (two dots in a row, or a leading dot), so the line was left as it was.`,
  labelTooLong: (line: number, label: string, octets: number) =>
    `Line ${line}: the label “${label}” is ${octets} characters long in xn-- form; DNS allows at most 63.`,
  labelFarTooLong: (line: number, length: number) =>
    `Line ${line}: a label is ${length} characters long, more than a whole domain name may hold (253), so the line was left as it was.`,
  nameTooLong: (line: number, octets: number) =>
    `Line ${line}: the name is ${octets} characters long in xn-- form; DNS allows at most 253.`,
});
