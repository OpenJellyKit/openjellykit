import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/byte-recipe', {
  // Categories
  catEncode: 'Encode',
  catDecode: 'Decode',
  catHash: 'Hash',
  catMac: 'Message authentication',
  catDerive: 'Key derivation',
  catEncrypt: 'Encrypt',
  catDecrypt: 'Decrypt',
  catCompress: 'Compress',
  catDecompress: 'Decompress',

  // Operations
  opBase64Encode: 'To Base64',
  opBase64EncodeSummary: 'Writes the bytes as Base64 text.',
  opBase64Decode: 'From Base64',
  opBase64DecodeSummary:
    'Reads Base64 text, in either alphabet, back into bytes. Spaces and line breaks are ignored.',
  opHexEncode: 'To hex',
  opHexEncodeSummary: 'Writes each byte as two hexadecimal digits.',
  opHexDecode: 'From hex',
  opHexDecodeSummary:
    'Reads hexadecimal text back into bytes. Bytes may be separated by spaces, colons or line breaks and written with 0x; a single digit between separators is one byte.',
  opUrlEncode: 'URL percent-encode',
  opUrlEncodeSummary:
    'Keeps letters, digits and - . _ ~ and writes every other byte as %XX (RFC 3986).',
  opUrlDecode: 'URL percent-decode',
  opUrlDecodeSummary: 'Turns each %XX back into its byte.',
  opMd5: 'MD5',
  opMd5Summary: '16-byte digest. Broken for collisions: use it only to match existing checksums.',
  opSha1: 'SHA-1',
  opSha1Summary: '20-byte digest. Broken for collisions: use it only to match existing checksums.',
  opSha256: 'SHA-256',
  opSha256Summary: '32-byte digest from the SHA-2 family.',
  opSha384: 'SHA-384',
  opSha384Summary: '48-byte digest from the SHA-2 family.',
  opSha512: 'SHA-512',
  opSha512Summary: '64-byte digest from the SHA-2 family.',
  opSha3: 'SHA3-256',
  opSha3Summary: '32-byte digest from the SHA-3 family.',
  opBlake2b: 'BLAKE2b',
  opBlake2bSummary: 'BLAKE2b digest of the length you choose.',
  opBlake3: 'BLAKE3',
  opBlake3Summary: '32-byte BLAKE3 digest.',
  opCrc32: 'CRC32',
  opCrc32Summary:
    'A 4-byte checksum that catches accidental damage. It offers no protection against deliberate changes.',
  opHmac: 'HMAC',
  opHmacSummary: 'A keyed digest: anyone with the same key can check that the data is unchanged.',
  opPbkdf2: 'PBKDF2-SHA-256',
  opPbkdf2Summary:
    'Derives key bytes from a password, a salt and a number of iterations (RFC 8018).',
  opGcmEncrypt: 'AES-GCM encrypt',
  opGcmEncryptSummary:
    'Authenticated encryption. The output is the ciphertext followed by the 16-byte tag.',
  opGcmDecrypt: 'AES-GCM decrypt',
  opGcmDecryptSummary:
    'Takes the ciphertext followed by its 16-byte tag, and refuses data whose tag does not verify.',
  opCbcEncrypt: 'AES-CBC encrypt',
  opCbcEncryptSummary:
    'Encryption without authentication: changed ciphertext is not detected. The output is the ciphertext only.',
  opCbcDecrypt: 'AES-CBC decrypt',
  opCbcDecryptSummary:
    'Decrypts AES-CBC ciphertext. Without authentication, a wrong key usually shows only as bad padding or garbage.',
  opCtrEncrypt: 'AES-CTR encrypt',
  opCtrEncryptSummary:
    'Encryption without authentication: changed ciphertext is not detected. The output is as long as the input.',
  opCtrDecrypt: 'AES-CTR decrypt',
  opCtrDecryptSummary:
    'Decrypts AES-CTR ciphertext. A wrong key or counter gives garbage, not an error.',
  opEnvelopeEncrypt: 'Password encrypt',
  opEnvelopeEncryptSummary:
    'The format of this site’s Encrypt Text and Encrypt File tools: PBKDF2-SHA-256 with 600,000 iterations, then AES-256-GCM, with a fresh random salt and nonce every run.',
  opEnvelopeDecrypt: 'Password decrypt',
  opEnvelopeDecryptSummary:
    'Opens data made by Password encrypt, or by this site’s Encrypt Text and Encrypt File tools.',
  opGzip: 'Gzip compress',
  opGzipSummary: 'Gzip format (RFC 1952), as .gz files use.',
  opGunzip: 'Gzip decompress',
  opGunzipSummary: 'Reads gzip data and checks its CRC32 and length.',
  opZlib: 'Zlib compress',
  opZlibSummary: 'Zlib format (RFC 1950): deflate data with a 2-byte header and an Adler-32 sum.',
  opUnzlib: 'Zlib decompress',
  opUnzlibSummary: 'Reads zlib data and checks its Adler-32 sum.',
  opDeflate: 'Raw deflate compress',
  opDeflateSummary: 'Bare deflate data (RFC 1951), with no header and no checksum.',
  opInflate: 'Raw deflate decompress',
  opInflateSummary: 'Reads bare deflate data. With no checksum, only broken structure is detected.',

  // Parameters
  pAlphabet: 'Alphabet',
  pAlphabetStandard: 'Standard (+ /, padded)',
  pAlphabetUrl: 'URL-safe (- _, unpadded)',
  pCase: 'Letters',
  pLower: 'Lower case',
  pUpper: 'Upper case',
  pSeparator: 'Between bytes',
  pSepNone: 'Nothing',
  pSepSpace: 'Space',
  pSepColon: 'Colon',
  pSpaces: 'Spaces',
  pSpacesPercent: 'As %20',
  pSpacesPlus: 'As + (form style)',
  pPlus: 'Plus signs',
  pPlusKeep: 'Keep as +',
  pPlusSpace: 'Read as spaces (form style)',
  pDigestBits: 'Digest length',
  pBits: (bits: number) => `${bits} bits`,
  pHash: 'Hash',
  pKeyFormat: 'Key written as',
  pFormatText: 'Text (UTF-8)',
  pFormatHex: 'Hex',
  pKey: 'Key',
  pKeyHexHelp: 'Hexadecimal: 32, 48 or 64 digits for a 128, 192 or 256-bit key.',
  pPasswordFrom: 'Password',
  pPasswordFromInput: 'The step’s input',
  pPasswordFromField: 'Typed here',
  pPassword: 'Password',
  pSaltFormat: 'Salt written as',
  pSalt: 'Salt',
  pIterations: 'Iterations',
  pLength: 'Output length',
  pLengthUnit: 'bytes',
  pNonce: 'Nonce',
  pNonceHelp:
    '12 bytes (24 hex digits) is standard; 16 is also accepted. Never reuse one with the same key.',
  pIv: 'IV',
  pIvHelp: '16 bytes (32 hex digits). Use a fresh random IV for every message.',
  pCounter: 'Initial counter block',
  pCounterHelp:
    '16 bytes (32 hex digits), counted up as a big-endian number. Never reuse one with the same key.',
  pAad: 'Additional data',
  pAadHelp:
    'Optional hex. Authenticated but not encrypted: decryption needs exactly the same bytes.',
  pPadding: 'Padding',
  pPaddingPkcs7: 'PKCS#7',
  pPaddingNone: 'None (whole blocks only)',
  pLevel: 'Level',

  // Parameter names inside sentences
  nKey: 'key',
  nPassword: 'password',
  nSalt: 'salt',
  nNonce: 'nonce',
  nIv: 'IV',
  nCounter: 'initial counter block',
  nAad: 'additional data',

  // Operation failures
  noWebCrypto:
    'This browser does not offer Web Crypto on this page, which this step needs. Open the page over HTTPS in a current browser.',
  notText: 'The input is not text: it contains bytes that are not valid UTF-8.',
  paramEmpty: (param: string) => `Enter the ${param}.`,
  paramNotHex: (param: string, reason: string) =>
    `The ${param} is not valid hexadecimal. ${reason}`,
  aesKeyLength: (bytes: number) =>
    `The key is ${pluralize(bytes, 'byte')}. AES takes a key of 16, 24 or 32 bytes (128, 192 or 256 bits).`,
  ivLength: (param: string, bytes: number) =>
    `The ${param} is ${pluralize(bytes, 'byte')}. It must be 16 bytes (32 hex digits).`,
  nonceLength: (bytes: number) =>
    `The nonce is ${pluralize(bytes, 'byte')}. It must be 12 or 16 bytes.`,
  gcmTooShort:
    'The input is shorter than the 16-byte tag, so it cannot be AES-GCM output with its tag.',
  gcmTag:
    'The authentication tag does not verify: the key, nonce or additional data is wrong, or the data has been changed.',
  cbcBlocks: (bytes: number) =>
    `The input is ${pluralize(bytes, 'byte')}, which is not a whole number of 16-byte AES blocks.`,
  cbcPadding:
    'The padding is not valid PKCS#7: the key or IV is wrong, the data is damaged, or it was not padded.',
  cbcEmpty:
    'There is no ciphertext. With PKCS#7 padding, AES-CBC output is at least one 16-byte block.',
  cbcNoPaddingBlocks: (bytes: number) =>
    `Without padding the input must be a whole number of 16-byte blocks; it is ${pluralize(bytes, 'byte')}.`,
  badPercent: (shown: string, position: number) =>
    `The “%” at byte ${position} is not followed by two hex digits (“${shown}”).`,
  pbkdf2NoPassword: 'The password is empty. PBKDF2 needs a password of at least one byte.',
  decompressedTooLarge: (limit: string) =>
    `The data decompresses to more than ${limit}, the most one step may produce. It stopped there, so a small file cannot fill the memory.`,
  compressedEmpty: 'There is no data to decompress.',
  notGzip: 'This is not gzip data: it does not start with the gzip signature (1f 8b).',
  notZlib: 'This is not zlib data: its 2-byte header is not valid.',
  truncated: 'The compressed data ends too early: part of it is missing.',
  damagedStream: 'The compressed data is damaged: its structure is broken.',
  gzipChecksum:
    'The gzip data is damaged or has extra bytes after its end: its CRC32 or length does not match what was decompressed.',
  zlibChecksum:
    'The zlib data is damaged or has extra bytes after its end: its Adler-32 sum does not match what was decompressed.',
  outputTooLarge: (limit: string) =>
    `This step would produce more than ${limit}, the most one step may produce.`,
  retainedTooLarge: (limit: string) =>
    `Keeping the output of every step would need more than ${limit} in all. Shorten the recipe or use a smaller input.`,
  paramRange: (label: string, min: string, max: string) =>
    `${label} must be a whole number from ${min} to ${max}.`,
  paramLength: (label: string, max: string) => `${label} is longer than ${max} characters.`,
  paramChoice: (label: string) => `${label} has a value this step does not offer.`,
  unexpected: (reason: string) => `It failed unexpectedly: ${reason}`,
  opFailed: (op: string, reason: string) => `${op}: ${reason}`,
  stepFailed: (step: number, op: string, reason: string) => `Step ${step}, ${op}: ${reason}`,

  // Recipe JSON
  notJson: 'That is not valid JSON, so it cannot be read as a recipe.',
  jsonTooLong: (limit: string) => `The recipe text is longer than ${limit}.`,
  notRecipe: 'This JSON is not a recipe: it needs an object with a "steps" list.',
  wrongFormat: 'This JSON is not a recipe for this tool: its "format" is not "byte-recipe".',
  wrongVersion: (version: string) =>
    `This recipe is in version ${version} of the format, which this tool cannot read. It reads version 1.`,
  tooManySteps: (count: number, max: number) =>
    `The recipe has ${count} steps; at most ${max} are allowed.`,
  unknownTopField: (name: string) => `The recipe has a field this tool does not know: “${name}”.`,
  stepNotObject: (step: number) => `Step ${step} is not an object with an "op".`,
  unknownOp: (step: number, op: string) =>
    `Step ${step} names an operation this tool does not have: “${op}”.`,
  unknownField: (step: number, name: string) =>
    `Step ${step} has a field this tool does not know: “${name}”.`,
  enabledNotBoolean: (step: number) => `In step ${step}, "enabled" must be true or false.`,
  paramsNotObject: (step: number) => `In step ${step}, "params" must be an object.`,
  unknownParam: (step: number, name: string) =>
    `Step ${step} has a setting its operation does not take: “${name}”.`,
  paramNotString: (step: number, name: string) => `In step ${step}, “${name}” must be text.`,
  paramTooLong: (step: number, name: string, max: number) =>
    `In step ${step}, “${name}” is longer than ${max} characters.`,
  paramNotChoice: (step: number, name: string, choices: string) =>
    `In step ${step}, “${name}” must be one of: ${choices}.`,
  paramNotInteger: (step: number, name: string, min: number, max: number) =>
    `In step ${step}, “${name}” must be a whole number from ${min} to ${max}.`,

  // Views
  bytes: (count: number) => pluralize(count, 'byte'),
});
