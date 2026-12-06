import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'batch-file-rename',
  category: 'files',
  title: 'Batch File Rename',
  description:
    'Rename many files at once with find and replace, regular expressions, numbering and dates, checking every new name before you save.',
  intro:
    'Give a pile of files consistent names: holiday photos, scanned pages, exported reports. Combine find and replace (plain text or a regular expression), a prefix and suffix, sequence numbers, the file’s date and letter case, and see each new name next to the old one as you type.\n\nNames that would clash, or that Windows, macOS or Linux would refuse, are marked before anything is saved. Download the renamed files as one ZIP, or, in a browser that can open a folder for writing (Chrome or Edge on a computer), rename them where they are.',
  keywords: [
    'bulk rename',
    'mass rename',
    'rename multiple files',
    'sequential numbering',
    'regex rename',
    'add prefix',
    'add date to file name',
    'file name changer',
    'renamer',
  ],
  related: [
    'files/zip-maker',
    'files/zip-extractor',
    'files/duplicate-file-finder',
    'files/folder-size-analyzer',
    'files/zip-browser',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Rules are applied in a fixed order: find and replace on the name without its extension, letter case, the number, the date, then the prefix and suffix around everything, and the extension last.',
    'Numbers follow the order you choose: as the files were added, by name in natural order (file2 before file10), or oldest first.',
    'Each new name is checked for characters such as / : * ? and for names like CON that some systems reserve, and against the other new names, ignoring letter case as macOS and Windows do.',
    'In a folder, files that would take each other’s names (a swap, or numbers shifting along) first move to temporary names, so no file is ever overwritten.',
  ],
  faq: [
    {
      q: 'Does it change the files themselves?',
      a: 'No. Only the names change. The contents are copied unchanged into the ZIP, or the files are renamed in place in the folder you chose.',
    },
    {
      q: 'Why is there no option to rename in my folder?',
      a: 'Renaming files where they are needs the File System Access API with folder write access, which only Chromium-based browsers on a computer offer. Elsewhere the tool saves the renamed files as a ZIP instead.',
    },
    {
      q: 'How do I use parts of the old name?',
      a: 'Turn on Regular expression and capture the parts with brackets, then use $1, $2 and so on in Replace with. For example, find (\\d{4})-(\\d{2}) and replace with $2.$1. A pattern that runs for more than two seconds is stopped.',
    },
    {
      q: 'Which date does the date option use?',
      a: 'Either today or each file’s last modified date, as the browser reports it, in your local time. Browsers do not give web pages the date a photo was taken or a file was created.',
    },
    {
      q: 'How many files can it handle?',
      a: 'Up to 2,000 files at once. For the ZIP download they may add up to 1 GB, since the archive is built in memory.',
    },
  ],
  accepts: {
    kinds: ['*'],
    minFiles: 2,
    action: 'Rename',
    intent: 'organize',
    relevance: 30,
    mixedKinds: true,
    prefersMany: true,
  },
  produces: { kinds: ['application/zip'] },
  limits: { maxFiles: 2000, maxTotalBytes: 1024 * 1024 * 1024 },
});
