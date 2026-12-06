import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/curl-command', {
  notCurl: 'This does not look like a curl command. It should start with the word curl.',
  unclosedSingle: "A single quote (') is opened but never closed.",
  unclosedDouble: 'A double quote (") is opened but never closed.',
  windowsCmd:
    'This looks like a Windows Command Prompt command (it uses ^ escapes). Copy it as "cURL (bash)" instead.',
  noUrl: 'The command has no URL.',
  unsupportedScheme: (scheme: string) =>
    `Only http and https addresses can be converted, and this one uses ${scheme}.`,
  mixedBody:
    'The command mixes form fields (-F) with request data (-d), which curl itself refuses to send.',
  missingValue: (option: string) => `The option ${option} needs a value after it.`,
  badMethod: (method: string) => `"${method}" is not a valid HTTP method name.`,
  badTimeout: (value: string) => `"${value}" is not a number of seconds.`,
  tooLong: 'This command has too many parts to convert.',
});
