/*
 * What qpdf 12.2.0 printed for `--json --json-key=encrypt` on real files, as
 * captured from the engine the site ships. Each is a run as the worker returns
 * it, so the tests read them through the same `checkResult` a tool's check
 * goes through.
 *
 * - plain: a PDF with no encryption.
 * - openPasswordAsUser / AsOwner: AES-256 with an open password, printing low,
 *   copying and editing off, forms and assembly on; opened with each password.
 * - permissionsOnly: AES-256, empty open password, everything denied.
 * - aes128AsUser: AES-128 (R4), printing denied, the rest allowed.
 * - rc4PermissionsOnly: 128-bit RC4 (R3), empty open password, only page
 *   editing denied.
 * - samePasswordBoth: AES-256 whose open and owner passwords are the same.
 * - needsPassword: a check of a protected file without its password.
 * - notAPdf: a check of a text file.
 */
import { code } from '@/lib/strings';
import type { QpdfRun } from '@/lib/vendor/qpdf-jobs';

export const captured = {
  plain: {
    code: 0,
    stdout: [
      '{\n  "version": 2,\n  "parameters": {\n    "decodelevel": "generalized"\n  },\n  "encrypt": {\n    "capabilities": {\n      "accessibility": true,\n      "extract": true,\n      "modify": true,\n      "modifyannotations": true,\n      "modifyassembly": true,\n      "modifyforms": true,\n      "modifyother": true,\n      "printhigh": true,\n      "printlow": true\n    },\n    "encrypted": false,\n    "ownerpasswordmatched": false,\n    "parameters": {\n      "P": 0,\n      "R": 0,\n      "V": 0,\n      "bits": 0,\n      "filemethod": "none",\n      "key": null,\n      "method": "none",\n      "streammethod": "none",\n      "stringmethod": "none"\n    },\n    "recovereduserpassword": null,\n    "userpasswordmatched": false\n  }\n}',
    ],
    stderr: [],
  },
  openPasswordAsUser: {
    code: 0,
    stdout: [
      '{\n  "version": 2,\n  "parameters": {\n    "decodelevel": "generalized"\n  },\n  "encrypt": {\n    "capabilities": {\n      "accessibility": true,\n      "extract": false,\n      "modify": false,\n      "modifyannotations": false,\n      "modifyassembly": true,\n      "modifyforms": true,\n      "modifyother": false,\n      "printhigh": false,\n      "printlow": true\n    },\n    "encrypted": true,\n    "ownerpasswordmatched": false,\n    "parameters": {\n      "P": -2108,\n      "R": 6,\n      "V": 5,\n      "bits": 256,\n      "filemethod": "AESv3",\n      "key": null,\n      "method": "AESv3",\n      "streammethod": "AESv3",\n      "stringmethod": "AESv3"\n    },\n    "recovereduserpassword": null,\n    "userpasswordmatched": true\n  }\n}',
    ],
    stderr: [],
  },
  openPasswordAsOwner: {
    code: 0,
    stdout: [
      '{\n  "version": 2,\n  "parameters": {\n    "decodelevel": "generalized"\n  },\n  "encrypt": {\n    "capabilities": {\n      "accessibility": true,\n      "extract": false,\n      "modify": false,\n      "modifyannotations": false,\n      "modifyassembly": true,\n      "modifyforms": true,\n      "modifyother": false,\n      "printhigh": false,\n      "printlow": true\n    },\n    "encrypted": true,\n    "ownerpasswordmatched": true,\n    "parameters": {\n      "P": -2108,\n      "R": 6,\n      "V": 5,\n      "bits": 256,\n      "filemethod": "AESv3",\n      "key": null,\n      "method": "AESv3",\n      "streammethod": "AESv3",\n      "stringmethod": "AESv3"\n    },\n    "recovereduserpassword": null,\n    "userpasswordmatched": false\n  }\n}',
    ],
    stderr: [],
  },
  permissionsOnly: {
    code: 0,
    stdout: [
      '{\n  "version": 2,\n  "parameters": {\n    "decodelevel": "generalized"\n  },\n  "encrypt": {\n    "capabilities": {\n      "accessibility": true,\n      "extract": false,\n      "modify": false,\n      "modifyannotations": false,\n      "modifyassembly": false,\n      "modifyforms": false,\n      "modifyother": false,\n      "printhigh": false,\n      "printlow": false\n    },\n    "encrypted": true,\n    "ownerpasswordmatched": false,\n    "parameters": {\n      "P": -3392,\n      "R": 6,\n      "V": 5,\n      "bits": 256,\n      "filemethod": "AESv3",\n      "key": null,\n      "method": "AESv3",\n      "streammethod": "AESv3",\n      "stringmethod": "AESv3"\n    },\n    "recovereduserpassword": null,\n    "userpasswordmatched": true\n  }\n}',
    ],
    stderr: [],
  },
  aes128AsUser: {
    code: 0,
    stdout: [
      '{\n  "version": 2,\n  "parameters": {\n    "decodelevel": "generalized"\n  },\n  "encrypt": {\n    "capabilities": {\n      "accessibility": true,\n      "extract": true,\n      "modify": true,\n      "modifyannotations": true,\n      "modifyassembly": true,\n      "modifyforms": true,\n      "modifyother": true,\n      "printhigh": false,\n      "printlow": false\n    },\n    "encrypted": true,\n    "ownerpasswordmatched": false,\n    "parameters": {\n      "P": -2056,\n      "R": 4,\n      "V": 4,\n      "bits": 128,\n      "filemethod": "AESv2",\n      "key": null,\n      "method": "AESv2",\n      "streammethod": "AESv2",\n      "stringmethod": "AESv2"\n    },\n    "recovereduserpassword": null,\n    "userpasswordmatched": true\n  }\n}',
    ],
    stderr: [],
  },
  rc4PermissionsOnly: {
    code: 0,
    stdout: [
      '{\n  "version": 2,\n  "parameters": {\n    "decodelevel": "generalized"\n  },\n  "encrypt": {\n    "capabilities": {\n      "accessibility": true,\n      "extract": true,\n      "modify": false,\n      "modifyannotations": true,\n      "modifyassembly": true,\n      "modifyforms": true,\n      "modifyother": false,\n      "printhigh": true,\n      "printlow": true\n    },\n    "encrypted": true,\n    "ownerpasswordmatched": false,\n    "parameters": {\n      "P": -12,\n      "R": 3,\n      "V": 2,\n      "bits": 128,\n      "filemethod": "RC4",\n      "key": null,\n      "method": "RC4",\n      "streammethod": "RC4",\n      "stringmethod": "RC4"\n    },\n    "recovereduserpassword": null,\n    "userpasswordmatched": true\n  }\n}',
    ],
    stderr: [],
  },
  samePasswordBoth: {
    code: 0,
    stdout: [
      '{\n  "version": 2,\n  "parameters": {\n    "decodelevel": "generalized"\n  },\n  "encrypt": {\n    "capabilities": {\n      "accessibility": true,\n      "extract": false,\n      "modify": false,\n      "modifyannotations": false,\n      "modifyassembly": true,\n      "modifyforms": true,\n      "modifyother": false,\n      "printhigh": false,\n      "printlow": true\n    },\n    "encrypted": true,\n    "ownerpasswordmatched": true,\n    "parameters": {\n      "P": -2108,\n      "R": 6,\n      "V": 5,\n      "bits": 256,\n      "filemethod": "AESv3",\n      "key": null,\n      "method": "AESv3",\n      "streammethod": "AESv3",\n      "stringmethod": "AESv3"\n    },\n    "recovereduserpassword": null,\n    "userpasswordmatched": true\n  }\n}',
    ],
    stderr: [],
  },
  needsPassword: { code: 2, stdout: [], stderr: ['qpdf: /input.pdf: invalid password'] },
  notAPdf: {
    code: 2,
    stdout: [],
    stderr: [
      code`WARNING: /input.pdf: can't find PDF header`,
      code`qpdf: /input.pdf: can't find startxref`,
    ],
  },
} satisfies Record<string, QpdfRun>;
