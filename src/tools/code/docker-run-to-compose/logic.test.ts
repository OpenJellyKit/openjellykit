import { load } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  composeToDockerRun,
  convert,
  dockerRunToCompose,
  durationSeconds,
  serviceName,
} from './logic';
import { s } from './strings';
import { scalar } from './yaml';

function failure(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

async function asyncFailure(promise: Promise<unknown>): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const compose = (command: string) => dockerRunToCompose(command).output;

describe('docker run → Compose', () => {
  it('converts a typical command', () => {
    expect(
      compose(
        'docker run -d --name web --restart unless-stopped -p 8080:80 -e TZ=UTC -v data:/var/lib/data nginx:1.27',
      ),
    ).toBe(
      [
        'services:',
        '  web:',
        '    image: nginx:1.27',
        '    container_name: web',
        '    restart: unless-stopped',
        '    ports:',
        '      - "8080:80"',
        '    environment:',
        '      - TZ=UTC',
        '    volumes:',
        '      - data:/var/lib/data',
        'volumes:',
        '  data:',
        '    name: data',
        '',
      ].join('\n'),
    );
  });

  it('produces YAML that parses back to the same values', () => {
    const { output, notes } = dockerRunToCompose(s.sample);
    const parsed = load(output) as {
      services: Record<string, Record<string, unknown>>;
      volumes: unknown;
      networks: unknown;
    };
    expect(parsed.services.web).toEqual({
      image: 'nginx:1.27-alpine',
      container_name: 'web',
      command: ['nginx', '-g', 'daemon off;'],
      restart: 'unless-stopped',
      ports: ['8080:80', '127.0.0.1:8443:443/tcp'],
      environment: ['TZ=Europe/Berlin', 'GREETING=Hello, world'],
      env_file: ['./web.env'],
      volumes: ['site-data:/usr/share/nginx/html:ro', './nginx.conf:/etc/nginx/nginx.conf'],
      networks: ['frontend'],
      healthcheck: { test: ['CMD-SHELL', 'curl -f http://localhost/ || exit 1'], interval: '30s' },
      mem_limit: '512m',
      cpus: '1.5',
    });
    expect(parsed.volumes).toEqual({ 'site-data': { name: 'site-data' } });
    expect(parsed.networks).toEqual({ frontend: { name: 'frontend', external: true } });
    expect(notes).toEqual([s.detachNote]);
  });

  it('reads grouped short flags, attached values and = forms', () => {
    const parsed = load(
      compose(
        'sudo docker container run -dit -p80:80 -eA=1 --name=api --privileged=false alpine sh',
      ),
    ) as { services: Record<string, Record<string, unknown>> };
    expect(parsed.services.api).toEqual({
      image: 'alpine',
      container_name: 'api',
      command: ['sh'],
      ports: ['80:80'],
      environment: ['A=1'],
      stdin_open: true,
      tty: true,
    });
  });

  it('handles --mount, host networking, ulimits, logging and healthchecks', () => {
    const parsed = load(
      compose(
        'docker run --mount type=bind,source=./src,target=/app,readonly --mount source=cache,target=/cache --network host --ulimit nofile=1024:2048 --ulimit nproc=64 --log-driver json-file --log-opt max-size=10m --health-retries 3 --stop-timeout 20 --entrypoint /bin/sh node:22 -c "npm start"',
      ),
    ) as { services: Record<string, Record<string, unknown>>; volumes: unknown };
    expect(parsed.services.node).toEqual({
      image: 'node:22',
      entrypoint: ['/bin/sh'],
      command: ['-c', 'npm start'],
      volumes: [
        { type: 'bind', source: './src', target: '/app', read_only: true },
        { source: 'cache', target: '/cache', type: 'volume' },
      ],
      network_mode: 'host',
      ulimits: { nofile: { soft: 1024, hard: 2048 }, nproc: 64 },
      logging: { driver: 'json-file', options: { 'max-size': '10m' } },
      healthcheck: { retries: 3 },
      stop_grace_period: '20s',
    });
    expect(parsed.volumes).toEqual({ cache: { name: 'cache' } });
  });

  it('treats a Windows drive path as a bind mount, not a volume named after the drive', () => {
    const parsed = load(
      compose('docker run -v C:\\\\data:/data -v d:/cache:/cache -v store:/store alpine'),
    ) as { services: Record<string, Record<string, unknown>>; volumes: unknown };
    expect(parsed.services.alpine?.volumes).toEqual([
      'C:\\data:/data',
      'd:/cache:/cache',
      'store:/store',
    ]);
    expect(parsed.volumes).toEqual({ store: { name: 'store' } });
  });

  it('notes what it leaves out, and warns about $', () => {
    const { notes } = dockerRunToCompose(
      'docker run --rm --gpus all -e HOME=$HOME --frobnicate img',
    );
    expect(notes).toEqual([
      s.removeNote,
      s.unsupported('--gpus'),
      s.unsupported('--frobnicate'),
      s.dollarNote,
    ]);
  });

  it('quotes values YAML would misread', () => {
    const parsed = load(
      compose('docker run -e DEBUG=yes -l "note=a: b # c" -e EMPTY= --hostname on img'),
    ) as { services: Record<string, Record<string, unknown>> };
    expect(parsed.services.img).toMatchObject({
      environment: ['DEBUG=yes', 'EMPTY='],
      labels: ['note=a: b # c'],
      hostname: 'on',
    });
    expect(scalar('on')).toBe('"on"');
    expect(scalar('1.5')).toBe('"1.5"');
    expect(scalar('8080:80')).toBe('"8080:80"');
    expect(scalar('nginx')).toBe('nginx');
    expect(scalar('@home')).toBe('"@home"');
    expect(scalar('a:')).toBe('"a:"');
    expect(scalar('-')).toBe('"-"');
    expect(scalar('Grüße 😀')).toBe('"Grüße 😀"');
  });

  it('keeps Unicode and keys named __proto__', () => {
    const parsed = load(compose("docker run -l 'été=☀' --sysctl __proto__=1 img")) as {
      services: Record<string, Record<string, unknown>>;
    };
    expect(parsed.services.img?.labels).toEqual(['été=☀']);
    expect(Object.keys(parsed.services.img?.sysctls as object)).toEqual(['__proto__']);
  });

  it('reports what is wrong with the command', () => {
    expect(failure(() => compose('docker ps')).message).toBe(s.notDockerRun);
    expect(failure(() => compose('kubectl run x')).message).toBe(s.notDockerRun);
    expect(failure(() => compose('docker run -d --rm')).message).toBe(s.noImage);
    expect(failure(() => compose('docker run --name')).message).toBe(s.missingValue('--name'));
    expect(failure(() => compose('docker run -p')).message).toBe(s.missingValue('-p'));
    expect(failure(() => compose('docker run --mount nonsense img')).message).toBe(
      s.badMount('nonsense'),
    );
    expect(failure(() => compose("docker run 'img")).message).toMatch(/never closed/);
  });

  it('names the service after the container or the image', () => {
    expect(serviceName(undefined, 'ghcr.io/acme/Web_App:1.2')).toBe('web_app');
    expect(serviceName('My Box', 'x')).toBe('my-box');
    expect(serviceName(undefined, 'img@sha256:abc')).toBe('img');
    expect(serviceName(undefined, '___')).toBe('app');
  });
});

describe('Compose → docker run', () => {
  it('converts each service into a command', async () => {
    const yaml = `
services:
  web:
    image: nginx:1.27
    container_name: web
    restart: always
    ports: ["8080:80", { target: 443, published: 8443, protocol: udp }]
    environment:
      TZ: UTC
      EMPTY:
    volumes:
      - data:/srv
      - { type: bind, source: ./conf, target: /etc/conf, read_only: true }
    networks: [front]
    command: nginx -g "daemon off;"
  worker:
    image: busybox
    tty: true
    stdin_open: true
    command: ["sh", "-c", "echo it's done"]
volumes:
  data:
    name: real-data
networks:
  front:
    name: shared-front
    external: true
`;
    const { output, notes } = await composeToDockerRun(yaml);
    expect(output).toBe(
      [
        'docker run \\',
        '  -d \\',
        '  --name web \\',
        '  --restart always \\',
        '  -p 8080:80 \\',
        '  -p 8443:443/udp \\',
        '  -e TZ=UTC \\',
        '  -e EMPTY \\',
        '  -v real-data:/srv \\',
        '  --mount type=bind,source=./conf,target=/etc/conf,readonly \\',
        '  --network shared-front \\',
        "  nginx:1.27 nginx -g 'daemon off;'",
        '',
        'docker run \\',
        '  -d \\',
        '  -i \\',
        '  -t \\',
        "  busybox sh -c 'echo it'\\''s done'",
        '',
      ].join('\n'),
    );
    expect(notes).toEqual([]);
  });

  it('round-trips the sample command', async () => {
    const { output } = dockerRunToCompose(s.sample);
    const back = await composeToDockerRun(output);
    expect(back.output).toContain("--health-cmd 'curl -f http://localhost/ || exit 1'");
    expect(back.output).toContain("nginx:1.27-alpine nginx -g 'daemon off;'");
    const again = dockerRunToCompose(back.output.trim());
    expect(again.output).toBe(output);
  });

  it('notes keys it cannot carry over and durations it cannot read', async () => {
    const { notes, output } = await composeToDockerRun(`
services:
  app:
    image: app
    build: .
    depends_on: [db]
    x-custom: 1
    stop_grace_period: 1m30s
  other:
    image: other
    stop_grace_period: soon
`);
    expect(notes).toEqual([
      s.unsupportedKey('app', 'build'),
      s.unsupportedKey('app', 'depends_on'),
      s.durationNote('other', 'soon'),
    ]);
    expect(output).toContain('--stop-timeout 90');
  });

  it('turns healthchecks of each form into options', async () => {
    const { output } = await composeToDockerRun(`
services:
  a:
    image: a
    healthcheck: { test: ["CMD", "curl", "-f", "http://x/a b"], retries: 3 }
  b:
    image: b
    healthcheck: { disable: true }
`);
    expect(output).toContain("--health-cmd 'curl -f '\\''http://x/a b'\\'''");
    expect(output).toContain('--health-retries 3');
    expect(output).toContain('--no-healthcheck');
  });

  it('reports YAML errors, a missing services section and a missing image', async () => {
    const bad = await asyncFailure(composeToDockerRun('services:\n  web: [\n'));
    expect(bad.message).toBe(s.notYaml);
    expect(bad.detail).toMatch(/^Line \d+: /);
    expect((await asyncFailure(composeToDockerRun('name: x'))).message).toBe(s.noServices);
    expect((await asyncFailure(composeToDockerRun('services: {}'))).message).toBe(s.noServices);
    expect(
      (await asyncFailure(composeToDockerRun('services:\n  app:\n    build: .'))).message,
    ).toBe(s.noImageFor('app'));
  });

  it('refuses deeply nested YAML instead of overflowing the stack', async () => {
    const deep = `services: ${'['.repeat(5000)}${']'.repeat(5000)}`;
    expect((await asyncFailure(composeToDockerRun(deep))).message).toBe(s.notYaml);
  });
});

describe('durationSeconds', () => {
  it('reads Compose durations', () => {
    expect(durationSeconds('45')).toBe(45);
    expect(durationSeconds('10s')).toBe(10);
    expect(durationSeconds('2m')).toBe(120);
    expect(durationSeconds('1h2m3s')).toBe(3723);
    expect(durationSeconds('500ms')).toBeUndefined();
    expect(durationSeconds('')).toBeUndefined();
  });
});

describe('convert', () => {
  it('gives nothing for blank input in either direction', async () => {
    expect(await convert('  ', { direction: 'toCompose' })).toEqual({ output: '', notes: [] });
    expect(await convert('\n', { direction: 'toRun' })).toEqual({ output: '', notes: [] });
  });
});
