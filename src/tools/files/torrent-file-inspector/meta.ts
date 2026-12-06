import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'torrent-file-inspector',
  category: 'files',
  title: 'Torrent File Inspector',
  description:
    'Open a .torrent file to see its name, file list, sizes, trackers and info hash, and copy a magnet link that points to the same content.',
  intro:
    'A .torrent file is a small index of something to download: names and sizes of the files, the size of each piece, the trackers to ask for peers and a fingerprint of the content. This tool reads that index and lays it out, so you can check what a torrent contains before a client starts fetching anything.\n\nIt computes the info hash (SHA-1 for BitTorrent v1, SHA-256 for v2, both for hybrid torrents) from the exact bytes of the file and builds the matching magnet link, with or without the trackers. The file is read on this device; no peer, tracker or server is contacted.',
  keywords: [
    'torrent viewer',
    'info hash',
    'magnet link',
    'torrent to magnet',
    'bittorrent',
    'tracker list',
    'torrent contents',
    'bencode',
  ],
  related: [
    'files/file-inspector',
    'files/hex-viewer',
    'files/zip-browser',
    'security/hash-generator',
    'files/file-type-detector',
  ],
  howItWorks: [
    'The file is decoded as bencode, the simple format of numbers, byte strings, lists and dictionaries that every .torrent file is written in.',
    'The info hash is the SHA-1 (v1) or SHA-256 (v2) of the info dictionary exactly as it is stored, so it matches what a client and a tracker would compute.',
    'Files come from the v1 file list, or from the v2 file tree when there is no v1 list. Padding files that only align pieces are counted separately.',
    'The magnet link carries the info hash, the name and, if you leave the option on, every tracker and web seed listed in the file.',
  ],
  faq: [
    {
      q: 'Does this tool download the torrent’s content or contact trackers?',
      a: 'No. It only reads the .torrent file you choose, on this device. It never connects to a tracker, to the DHT or to any peer, so it cannot tell how many people are sharing the content.',
    },
    {
      q: 'Why does a torrent have two info hashes?',
      a: 'BitTorrent v2 hashes the info dictionary with SHA-256 instead of SHA-1. A hybrid torrent carries both v1 and v2 data, so it has a hash for each and its magnet link lists both.',
    },
    {
      q: 'What does private mean?',
      a: 'A private torrent asks clients to find peers only through the trackers it lists, with the DHT and peer exchange turned off. It is common on invite-only trackers.',
    },
    {
      q: 'How large a torrent file can it read?',
      a: 'Up to 64 MB, far more than a .torrent of thousands of files needs. A list of more than 1,000 files is cut to the first 1,000, with the total still counted.',
    },
  ],
  accepts: {
    kinds: ['application/x-bittorrent'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Inspect torrent',
    intent: 'inspect',
    relevance: 95,
    bestFor: ['application/x-bittorrent'],
  },
  limits: { maxInputBytes: 64 * 1024 * 1024 },
});
