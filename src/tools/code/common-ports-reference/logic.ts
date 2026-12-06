import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Transport = 'tcp' | 'udp' | 'both';

/** Each port and the transport it is used over. Its name and description live in strings.ts. */
const PORTS: readonly (readonly [number, Transport])[] = [
  [7, 'both'],
  [20, 'tcp'],
  [21, 'tcp'],
  [22, 'tcp'],
  [23, 'tcp'],
  [25, 'tcp'],
  [43, 'tcp'],
  [53, 'both'],
  [67, 'udp'],
  [68, 'udp'],
  [69, 'udp'],
  [79, 'tcp'],
  [80, 'tcp'],
  [88, 'both'],
  [110, 'tcp'],
  [111, 'both'],
  [113, 'tcp'],
  [119, 'tcp'],
  [123, 'udp'],
  [135, 'both'],
  [137, 'udp'],
  [138, 'udp'],
  [139, 'tcp'],
  [143, 'tcp'],
  [161, 'udp'],
  [162, 'udp'],
  [179, 'tcp'],
  [389, 'both'],
  [443, 'both'],
  [445, 'tcp'],
  [464, 'both'],
  [465, 'tcp'],
  [500, 'udp'],
  [502, 'tcp'],
  [514, 'udp'],
  [515, 'tcp'],
  [520, 'udp'],
  [546, 'udp'],
  [547, 'udp'],
  [548, 'tcp'],
  [554, 'both'],
  [587, 'tcp'],
  [631, 'both'],
  [636, 'tcp'],
  [853, 'both'],
  [873, 'tcp'],
  [989, 'tcp'],
  [990, 'tcp'],
  [993, 'tcp'],
  [995, 'tcp'],
  [1080, 'tcp'],
  [1194, 'both'],
  [1433, 'tcp'],
  [1434, 'udp'],
  [1521, 'tcp'],
  [1701, 'udp'],
  [1723, 'tcp'],
  [1812, 'udp'],
  [1813, 'udp'],
  [1883, 'tcp'],
  [1900, 'udp'],
  [1935, 'tcp'],
  [2049, 'both'],
  [2181, 'tcp'],
  [2375, 'tcp'],
  [2376, 'tcp'],
  [2377, 'tcp'],
  [2379, 'tcp'],
  [2380, 'tcp'],
  [3000, 'tcp'],
  [3128, 'tcp'],
  [3260, 'tcp'],
  [3268, 'tcp'],
  [3306, 'tcp'],
  [3389, 'both'],
  [3478, 'both'],
  [3690, 'tcp'],
  [4317, 'tcp'],
  [4318, 'tcp'],
  [4369, 'tcp'],
  [4500, 'udp'],
  [4789, 'udp'],
  [5000, 'tcp'],
  [5060, 'both'],
  [5061, 'tcp'],
  [5222, 'tcp'],
  [5269, 'tcp'],
  [5353, 'udp'],
  [5355, 'both'],
  [5432, 'tcp'],
  [5601, 'tcp'],
  [5671, 'tcp'],
  [5672, 'tcp'],
  [5900, 'tcp'],
  [5984, 'tcp'],
  [5985, 'tcp'],
  [5986, 'tcp'],
  [6000, 'tcp'],
  [6379, 'tcp'],
  [6443, 'tcp'],
  [6514, 'tcp'],
  [6667, 'tcp'],
  [6881, 'both'],
  [8000, 'tcp'],
  [8080, 'tcp'],
  [8086, 'tcp'],
  [8200, 'tcp'],
  [8443, 'tcp'],
  [8500, 'tcp'],
  [8883, 'tcp'],
  [9042, 'tcp'],
  [9090, 'tcp'],
  [9092, 'tcp'],
  [9100, 'tcp'],
  [9200, 'tcp'],
  [9300, 'tcp'],
  [9418, 'tcp'],
  [10250, 'tcp'],
  [11211, 'both'],
  [15672, 'tcp'],
  [19132, 'udp'],
  [25565, 'tcp'],
  [27015, 'both'],
  [27017, 'tcp'],
  [51820, 'udp'],
];

export type Port = { port: number; transport: Transport; name: string; description: string };

function word(prefix: 'n' | 'd', port: number): string {
  const value = s[(prefix + String(port)) as keyof typeof s];
  return typeof value === 'string' ? value : '';
}

/** Every port, read from the strings table each time so a change of language applies. */
export function ports(): Port[] {
  return PORTS.map(([port, transport]) => ({
    port,
    transport,
    name: word('n', port),
    description: word('d', port),
  }));
}

/** At or below this many matches each port gets its full entry; above it, a table. */
export const DETAIL_LIMIT = 8;
const MAX_PORT = 65535;

function transportLabel(transport: Transport): string {
  return transport === 'both' ? s.both : transport === 'tcp' ? s.tcp : s.udp;
}

export function findPorts(query: string, protocol: Inputs['protocol']): Port[] {
  const wanted = query.trim().toLowerCase();
  const range = /^(\d{1,5})\s*[-–]\s*(\d{1,5})$/.exec(wanted);
  return ports().filter((entry) => {
    if (protocol !== 'any' && entry.transport !== 'both' && entry.transport !== protocol) {
      return false;
    }
    if (!wanted) return true;
    if (range) {
      const low = Math.min(Number(range[1]), Number(range[2]));
      const high = Math.max(Number(range[1]), Number(range[2]));
      return entry.port >= low && entry.port <= high;
    }
    const digits = String(entry.port);
    if (/^\d+$/.test(wanted)) return digits.startsWith(wanted);
    const haystack = [digits, entry.name, entry.description, transportLabel(entry.transport)]
      .join(' ')
      .toLowerCase();
    return wanted.split(/\s+/).every((term) => haystack.includes(term));
  });
}

export function lookup(inputs: Inputs): Readout {
  const found = findPorts(inputs.query, inputs.protocol);
  const total = PORTS.length;
  const typed = inputs.query.trim();
  if (found.length === 0) {
    const outOfRange = /^\d+$/.test(typed) && Number(typed) > MAX_PORT;
    return {
      summary: { tone: 'warn', text: s.noMatch },
      sections: [{ kind: 'note', tone: 'info', text: outOfRange ? s.rangeAbove : s.noMatchHint }],
    };
  }
  const summary = { tone: 'neutral' as const, text: s.matches(found.length, total) };

  if (found.length > DETAIL_LIMIT) {
    const sections: ReadoutSection[] = [
      {
        kind: 'table',
        columns: [s.portColumn, s.protocolColumn, s.serviceColumn, s.description],
        rows: found.map((entry) => [
          String(entry.port),
          transportLabel(entry.transport),
          entry.name,
          entry.description,
        ]),
        numeric: [0],
      },
      { kind: 'note', tone: 'neutral', text: s.narrowHint },
    ];
    return { summary, sections };
  }
  const sections: ReadoutSection[] = found.map((entry) => ({
    kind: 'rows',
    title: s.title(entry.port, entry.name),
    rows: [
      { label: s.protocolColumn, value: transportLabel(entry.transport) },
      { label: s.description, value: entry.description },
    ],
  }));
  if (found.every((entry) => entry.port <= 1023)) {
    sections.push({ kind: 'note', tone: 'info', text: s.wellKnown });
  }
  return { summary, sections };
}
