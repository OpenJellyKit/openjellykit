import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/http-request', {
  noUrl: 'Enter the address the request goes to.',
  badUrl: 'That address could not be read as a URL.',
  badUrlDetail: 'Write it in full, starting with https:// or http://.',
  badScheme: (scheme: string) =>
    `Only http and https addresses can be requested; this one starts with ${scheme}.`,
  badHeaderLine: (line: number) => `Header line ${line} has no colon between name and value.`,
  headerFormat: 'Write one header per line, as Name: value.',
  badHeaderName: (name: string) => `“${name}” is not a valid header name.`,
  headerNameRule: "A header name may contain letters, digits and ! # $ % & ' * + - . ^ _ ` | ~.",
  badJson: 'The body is not valid JSON.',
  tooDeep: (levels: number) => `The JSON body nests more than ${levels} levels deep.`,
  badFormLine: (field: string) => `The form field “${field}” has no name before its = sign.`,
});
