import { emitCode, parseCurl, type CurlNote, type Unsupported } from '@/engines/curl-command';
import type { CurlConverterOptions } from './options';
import { s } from './strings';

function describeNote(note: CurlNote): string {
  switch (note.kind) {
    case 'ignored-option':
      return s.ignoredOption(note.option);
    case 'unknown-option':
      return s.unknownOption(note.option);
    case 'reads-file':
      return s.readsFile(note.option, note.path);
    case 'extra-url':
      return s.extraUrl(note.url);
    case 'more-commands':
      return s.moreCommands;
    case 'no-password':
      return s.noPassword;
    case 'other-auth':
      return s.otherAuth(note.option);
    case 'bad-header':
      return s.badHeader(note.header);
  }
}

function describeUnsupported(kind: Unsupported): string {
  return kind === 'insecure' ? s.insecure : s.partType;
}

export type Conversion = { output: string; notes: string[] };

/** Turns a curl command into code for the chosen language, listing what did not carry over. */
export function convertCurl(input: string, options: CurlConverterOptions): Conversion {
  const { request, notes } = parseCurl(input);
  const { code, unsupported } = emitCode(request, options.target);
  const messages = [...notes.map(describeNote), ...unsupported.map(describeUnsupported)];
  return { output: code, notes: [...new Set(messages)] };
}
