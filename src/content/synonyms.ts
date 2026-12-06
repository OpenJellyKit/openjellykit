/**
 * Site-wide search synonyms. Each row is a group of words that should find the
 * same tools. Tool-specific terms belong in that tool's `keywords`; this list is
 * for vocabulary that applies across many tools.
 */
export const synonymGroups: readonly (readonly string[])[] = [
  ['image', 'picture', 'photo', 'pic', 'img', 'graphic'],
  ['compress', 'shrink', 'reduce', 'optimize', 'optimise', 'smaller', 'minify'],
  ['convert', 'converter', 'change', 'transform', 'turn', 'export'],
  ['merge', 'combine', 'join', 'concat', 'concatenate', 'append'],
  ['split', 'separate', 'divide', 'extract', 'cut'],
  ['trim', 'cut', 'clip', 'crop', 'shorten'],
  ['video', 'movie', 'clip', 'film'],
  ['audio', 'sound', 'music', 'song'],
  ['generate', 'generator', 'create', 'creator', 'make', 'maker', 'build', 'builder', 'random'],
  ['format', 'formatter', 'beautify', 'beautifier', 'prettify', 'pretty', 'indent', 'tidy'],
  ['validate', 'validator', 'check', 'checker', 'lint', 'verify'],
  ['decode', 'decoder', 'parse', 'parser', 'read', 'inspect', 'view', 'viewer'],
  ['encode', 'encoder', 'escape'],
  ['color', 'colour'],
  ['zip', 'archive', 'unzip', 'compress'],
  ['remove', 'delete', 'strip', 'clean'],
  ['resize', 'scale', 'dimensions', 'size'],
  ['password', 'passphrase', 'passcode'],
  ['calculator', 'calc', 'calculate', 'compute'],
  ['spreadsheet', 'excel', 'xlsx', 'sheet', 'table'],
  ['compare', 'diff', 'difference', 'changes'],
  ['count', 'counter', 'length'],
  ['hash', 'checksum', 'digest'],
  ['document', 'doc', 'pdf'],
  ['time', 'date', 'timestamp', 'epoch'],
  ['loan', 'mortgage', 'repayment'],
  ['invoice', 'bill', 'receipt'],
  ['text', 'string', 'words'],
];
