import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/json-minifier', {
  inputLabel: 'JSON',
  inputPlaceholder: 'Paste JSON here, or drop a .json file',
  outputLabel: 'Minified JSON',
  smaller: (before: string, after: string, percent: string, saved: string) =>
    `${before} down to ${after}: ${percent}% smaller, ${saved} bytes removed.`,
  alreadyMinified: (size: string) =>
    `This JSON is already as compact as it can be (${size}). Nothing was removed.`,
  duplicates: (count: number, key: string, line: number, column: number) =>
    `${count === 1 ? 'A key is' : `${count} keys are`} repeated in the same object, the first "${key}" at line ${line}, column ${column}. Only the last value of each was kept.`,
  sample:
    '{\n    "service": "billing-api",\n    "replicas": 3,\n    "env": {\n        "LOG_LEVEL": "info",\n        "TIMEOUT_MS": 2500\n    },\n    "routes": [\n        { "path": "/invoices", "methods": ["GET", "POST"] },\n        { "path": "/invoices/:id", "methods": ["GET", "PATCH", "DELETE"] }\n    ],\n    "healthcheck": { "path": "/healthz", "interval": "10s" },\n    "owner": "Équipe paiements"\n}\n',
});
