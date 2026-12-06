import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pe-elf-inspector',
  category: 'files',
  title: 'PE and ELF Executable Inspector',
  description:
    'Read the headers, sections, imports, exports and security flags of Windows .exe and .dll files and Linux ELF programs and libraries.',
  intro:
    'Drop a Windows program or library (.exe, .dll, .sys) or a Linux one (an ELF executable, a .so library or a .o object) to see how it was built. The tool names the architecture and the kind of file, lists its sections and segments, the libraries and functions it imports, the functions a DLL exports, and protections such as ASLR, DEP, Control Flow Guard, RELRO and a non-executable stack.\n\nThe file is only read, on this device: nothing in it is run, and nothing is uploaded. That makes it a quick, safe way to check what an unfamiliar binary depends on before you trust it.',
  keywords: [
    'exe viewer',
    'dll exports',
    'import table',
    'portable executable',
    'elf header',
    'executable sections',
    'linux binary info',
    'binary analysis',
    'shared library dependencies',
    'aslr check',
  ],
  related: [
    'files/file-inspector',
    'files/hex-viewer',
    'files/file-type-detector',
    'security/hash-generator',
    'files/apk-inspector',
  ],
  howItWorks: [
    'The first bytes decide the format: MZ followed by a PE header for Windows, the ELF signature for Linux and other Unix systems.',
    'Every offset is read from the file and checked against its length before use, so a damaged or hostile file cannot make the tool read past its end.',
    'For PE files the import, delay-load, export and debug directories are followed through the section table, giving the DLLs and functions used and the PDB path.',
    'For ELF files the dynamic section gives the libraries needed and the run path, and the dynamic symbol table gives the imported symbols.',
  ],
  faq: [
    {
      q: 'Is it safe to inspect malware with this tool?',
      a: 'The file is only read as bytes; nothing in it is executed, and it never leaves this device. Your browser or operating system may still warn about or quarantine a known malicious download before it reaches the page.',
    },
    {
      q: 'Does it verify the digital signature of a Windows file?',
      a: 'No. It tells you whether an Authenticode signature block is present, but checking it needs the certificate chain and revocation services, which a private, offline page cannot reach.',
    },
    {
      q: 'Can it read macOS programs?',
      a: 'No. Mach-O files are recognised and named, but only Windows PE and ELF files are decoded.',
    },
    {
      q: 'How large a file can it open?',
      a: 'Up to 512 MB. The whole file is read into memory, and tables longer than 2,000 rows are cut, with the rest counted.',
    },
  ],
  accepts: {
    kinds: ['application/vnd.microsoft.portable-executable', 'application/x-elf'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Inspect executable',
    intent: 'inspect',
    relevance: 90,
    bestFor: ['application/vnd.microsoft.portable-executable', 'application/x-elf'],
  },
  limits: { maxInputBytes: 512 * 1024 * 1024, warnBytes: 128 * 1024 * 1024 },
});
