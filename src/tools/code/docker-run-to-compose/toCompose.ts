import { splitCommand } from '@/engines/curl-command';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';
import { toYaml, type YamlMap, type YamlValue } from './yaml';

type Service = YamlMap;

type Context = {
  service: Service;
  volumes: YamlMap;
  networks: YamlMap;
  notes: string[];
};

type Handler = (context: Context, value: string, option: string) => void;

function list(service: Service, key: string): YamlValue[] {
  const existing = service.get(key);
  if (Array.isArray(existing)) return existing;
  const created: YamlValue[] = [];
  service.set(key, created);
  return created;
}

function map(parent: YamlMap, key: string): YamlMap {
  const existing = parent.get(key);
  if (existing instanceof Map) return existing;
  const created: YamlMap = new Map();
  parent.set(key, created);
  return created;
}

const push =
  (key: string): Handler =>
  ({ service }, value) =>
    list(service, key).push(value);
const assign =
  (key: string): Handler =>
  ({ service }, value) =>
    service.set(key, value);
const flag =
  (key: string): Handler =>
  ({ service }) =>
    service.set(key, true);
const unsupported: Handler = ({ notes }, _value, option) => notes.push(s.unsupported(option));

/** A volume source that is a name rather than a path is a named volume, which Compose must declare. */
function isNamedVolume(source: string): boolean {
  return source !== '' && !/^[./~$\\]/.test(source) && !/^[A-Za-z]:[\\/]/.test(source);
}

const volume: Handler = (context, value) => {
  list(context.service, code`volumes`).push(value);
  // A Windows drive path (C:\data:/data) is a bind mount, whatever its first colon suggests.
  const source = /^[A-Za-z]:[\\/]/.test(value) ? value : (value.split(':')[0] ?? '');
  // "-v /data" alone is an anonymous volume; only "name:/path" names one.
  if (value.includes(':') && isNamedVolume(source)) {
    map(context.volumes, source).set(code`name`, source);
  }
};

const MOUNT_KEYS: Record<string, string> = {
  type: code`type`,
  source: code`source`,
  src: code`source`,
  target: code`target`,
  destination: code`target`,
  dst: code`target`,
};

const mount: Handler = (context, value) => {
  const entry: YamlMap = new Map();
  for (const part of value.split(',')) {
    const [rawKey = '', ...rest] = part.split('=');
    const key = rawKey.trim().toLowerCase();
    const setting = rest.join('=');
    if (key === 'readonly' || key === 'ro') {
      if (setting === '' || setting === 'true' || setting === '1') entry.set(code`read_only`, true);
    } else if (Object.hasOwn(MOUNT_KEYS, key) && setting !== '') {
      entry.set(MOUNT_KEYS[key] ?? key, setting);
    } else {
      throw new ToolError(s.badMount(value));
    }
  }
  if (!entry.has(code`target`)) throw new ToolError(s.badMount(value));
  if (!entry.has(code`type`)) entry.set(code`type`, code`volume`);
  const source = entry.get(code`source`);
  if (
    entry.get(code`type`) === code`volume` &&
    typeof source === 'string' &&
    isNamedVolume(source)
  ) {
    map(context.volumes, source).set(code`name`, source);
  }
  list(context.service, code`volumes`).push(entry);
};

const network: Handler = (context, value) => {
  const name = value.split(':')[0] ?? value;
  if (/^(host|none|bridge|default)$/.test(name) || name.startsWith('container:')) {
    context.service.set(code`network_mode`, value);
    return;
  }
  list(context.service, code`networks`).push(name);
  const declared = map(context.networks, name);
  declared.set(code`name`, name);
  // docker run only joins networks that exist already, so Compose should not create it.
  declared.set(code`external`, true);
};

const health =
  (key: string, number = false): Handler =>
  ({ service }, value) =>
    map(service, code`healthcheck`).set(key, number && /^\d+$/.test(value) ? Number(value) : value);

const keyValue =
  (key: string): Handler =>
  ({ service }, value) => {
    const [name = '', ...rest] = value.split('=');
    map(service, key).set(name, rest.join('='));
  };

const ulimit: Handler = ({ service }, value) => {
  const [name = '', limits = ''] = value.split('=');
  const [soft = '', hard] = limits.split(':');
  const number = (text: string) => (/^-?\d+$/.test(text) ? Number(text) : text);
  if (hard === undefined) {
    map(service, code`ulimits`).set(name, number(soft));
  } else {
    const entry: YamlMap = new Map();
    entry.set(code`soft`, number(soft));
    entry.set(code`hard`, number(hard));
    map(service, code`ulimits`).set(name, entry);
  }
};

type Spec = { names: string[]; value: boolean; handle: Handler };

const spec = (names: string, value: boolean, handle: Handler): Spec => ({
  names: names.split(' '),
  value,
  handle,
});

const SPECS: Spec[] = [
  spec('-d --detach', false, ({ notes }) => notes.push(s.detachNote)),
  spec('--rm', false, ({ notes }) => notes.push(s.removeNote)),
  spec('-i --interactive', false, flag(code`stdin_open`)),
  spec('-t --tty', false, flag(code`tty`)),
  spec('--privileged', false, flag(code`privileged`)),
  spec('--read-only', false, flag(code`read_only`)),
  spec('--init', false, flag(code`init`)),
  spec('--oom-kill-disable', false, flag(code`oom_kill_disable`)),
  spec('--no-healthcheck', false, ({ service }) =>
    map(service, code`healthcheck`).set(code`disable`, true),
  ),
  spec(code`-P --publish-all --sig-proxy --disable-content-trust -q --quiet`, false, unsupported),
  spec('--name', true, (context, value) => context.service.set(code`container_name`, value)),
  spec('-p --publish', true, push(code`ports`)),
  spec('--expose', true, push(code`expose`)),
  spec('-e --env', true, push(code`environment`)),
  spec('--env-file', true, push(code`env_file`)),
  spec('-v --volume', true, volume),
  spec('--mount', true, mount),
  spec('--tmpfs', true, push(code`tmpfs`)),
  spec('-w --workdir', true, assign(code`working_dir`)),
  spec('-u --user', true, assign(code`user`)),
  spec('-h --hostname', true, assign(code`hostname`)),
  spec('--domainname', true, assign(code`domainname`)),
  spec('--entrypoint', true, ({ service }, value) =>
    service.set(code`entrypoint`, { flow: [value] }),
  ),
  spec('--restart', true, assign(code`restart`)),
  spec('--network --net', true, network),
  spec('-l --label', true, push(code`labels`)),
  spec('--add-host', true, push(code`extra_hosts`)),
  spec('--dns', true, push(code`dns`)),
  spec('--dns-search', true, push(code`dns_search`)),
  spec('--dns-option --dns-opt', true, push(code`dns_opt`)),
  spec('--cap-add', true, push(code`cap_add`)),
  spec('--cap-drop', true, push(code`cap_drop`)),
  spec('--device', true, push(code`devices`)),
  spec('--security-opt', true, push(code`security_opt`)),
  spec('--group-add', true, push(code`group_add`)),
  spec('--link', true, push(code`links`)),
  spec('--volumes-from', true, push(code`volumes_from`)),
  spec('--sysctl', true, keyValue(code`sysctls`)),
  spec('--log-driver', true, ({ service }, value) =>
    map(service, code`logging`).set(code`driver`, value),
  ),
  spec('--log-opt', true, ({ service }, value) => {
    const [name = '', ...rest] = value.split('=');
    map(map(service, code`logging`), code`options`).set(name, rest.join('='));
  }),
  spec('--ulimit', true, ulimit),
  spec('-m --memory', true, assign(code`mem_limit`)),
  spec('--memory-reservation', true, assign(code`mem_reservation`)),
  spec('--memory-swap', true, assign(code`memswap_limit`)),
  spec('--cpus', true, assign(code`cpus`)),
  spec('-c --cpu-shares', true, ({ service }, value) =>
    service.set(code`cpu_shares`, /^\d+$/.test(value) ? Number(value) : value),
  ),
  spec('--cpuset-cpus', true, assign(code`cpuset`)),
  spec('--shm-size', true, assign(code`shm_size`)),
  spec('--pids-limit', true, ({ service }, value) =>
    service.set(code`pids_limit`, /^-?\d+$/.test(value) ? Number(value) : value),
  ),
  spec('--platform', true, assign(code`platform`)),
  spec('--pull', true, assign(code`pull_policy`)),
  spec('--stop-signal', true, assign(code`stop_signal`)),
  spec('--stop-timeout', true, ({ service }, value) =>
    service.set(code`stop_grace_period`, /^\d+$/.test(value) ? `${value}s` : value),
  ),
  spec('--health-cmd', true, ({ service }, value) =>
    map(service, code`healthcheck`).set(code`test`, { flow: [code`CMD-SHELL`, value] }),
  ),
  spec('--health-interval', true, health(code`interval`)),
  spec('--health-timeout', true, health(code`timeout`)),
  spec('--health-retries', true, health(code`retries`, true)),
  spec('--health-start-period', true, health(code`start_period`)),
  spec('--health-start-interval', true, health(code`start_interval`)),
  spec('--ipc', true, assign(code`ipc`)),
  spec('--pid', true, assign(code`pid`)),
  spec('--userns', true, assign(code`userns_mode`)),
  spec('--uts', true, assign(code`uts`)),
  spec('--runtime', true, assign(code`runtime`)),
  spec('--mac-address', true, assign(code`mac_address`)),
  spec('--cgroup-parent', true, assign(code`cgroup_parent`)),
  spec('--cgroupns', true, assign(code`cgroup`)),
  spec('--isolation', true, assign(code`isolation`)),
  spec('--storage-opt', true, keyValue(code`storage_opt`)),
  spec('--network-alias --net-alias', true, unsupported),
  spec(
    '-a --attach --detach-keys --cidfile --gpus --ip --ip6 --link-local-ip --blkio-weight --blkio-weight-device --cpu-period --cpu-quota --cpu-rt-period --cpu-rt-runtime --cpuset-mems --device-cgroup-rule --device-read-bps --device-read-iops --device-write-bps --device-write-iops --kernel-memory --memory-swappiness --oom-score-adj --label-file --volume-driver --annotation',
    true,
    unsupported,
  ),
];

const BY_NAME = new Map<string, Spec>();
for (const entry of SPECS) for (const name of entry.names) BY_NAME.set(name, entry);

const SERVICE_ORDER = [
  'image',
  'container_name',
  'entrypoint',
  'command',
  'restart',
  'ports',
  'expose',
  'environment',
  'env_file',
  'volumes',
  'tmpfs',
  'network_mode',
  'networks',
];

/** A Compose service name from the container name or the image: "ghcr.io/acme/web-app:1.2" → "web-app". */
export function serviceName(containerName: string | undefined, image: string): string {
  const base = containerName ?? image.split('@')[0]?.split('/').pop()?.split(':')[0] ?? '';
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '');
  return cleaned === '' ? code`app` : cleaned;
}

/** Reads a docker run command and writes the docker-compose.yml that starts the same container. */
export function dockerRunToCompose(command: string): { output: string; notes: string[] } {
  const { words } = splitCommand(command);
  let index = 0;
  if (words[index] === 'sudo') index += 1;
  if (words[index] !== 'docker' && words[index] !== 'podman') throw new ToolError(s.notDockerRun);
  index += 1;
  if (words[index] === 'container') index += 1;
  if (words[index] !== 'run') throw new ToolError(s.notDockerRun);
  index += 1;

  const context: Context = {
    service: new Map(),
    volumes: new Map(),
    networks: new Map(),
    notes: [],
  };
  let image: string | undefined;

  while (index < words.length) {
    const word = words[index] ?? '';
    index += 1;
    if (word === '--') {
      image = words[index];
      index += 1;
      break;
    }
    if (!word.startsWith('-') || word === '-') {
      image = word;
      break;
    }
    if (word.startsWith('--')) {
      const equals = word.indexOf('=');
      const name = equals < 0 ? word : word.slice(0, equals);
      const entry = BY_NAME.get(name);
      if (!entry) {
        // Unknown options are assumed to stand alone; a value written with = goes with them.
        context.notes.push(s.unsupported(name));
        continue;
      }
      if (entry.value) {
        const value = equals < 0 ? words[index] : word.slice(equals + 1);
        if (equals < 0) index += 1;
        if (value === undefined) throw new ToolError(s.missingValue(name));
        entry.handle(context, value, name);
      } else if (equals < 0 || !/^(false|0)$/i.test(word.slice(equals + 1))) {
        entry.handle(context, '', name);
      }
      continue;
    }
    // Short options, possibly grouped: -dit, -p80:80, -e KEY=v.
    for (let at = 1; at < word.length; at += 1) {
      const name = `-${word[at] ?? ''}`;
      const entry = BY_NAME.get(name);
      if (!entry) {
        context.notes.push(s.unsupported(name));
        continue;
      }
      if (!entry.value) {
        entry.handle(context, '', name);
        continue;
      }
      let value = word.slice(at + 1);
      if (value.startsWith('=')) value = value.slice(1);
      if (value === '') {
        const next = words[index];
        if (next === undefined) throw new ToolError(s.missingValue(name));
        value = next;
        index += 1;
      }
      entry.handle(context, value, name);
      break;
    }
  }
  if (!image) throw new ToolError(s.noImage);
  const args = words.slice(index);

  const { service } = context;
  service.set(code`image`, image);
  if (args.length > 0) service.set(code`command`, { flow: args });
  const ordered: YamlMap = new Map();
  for (const key of SERVICE_ORDER) {
    const value = service.get(key);
    if (value !== undefined) ordered.set(key, value);
  }
  // Everything else in a fixed order, so the same settings always give the same file.
  const rest = [...service.keys()].filter((key) => !ordered.has(key)).sort();
  for (const key of rest) ordered.set(key, service.get(key) as YamlValue);

  const name = serviceName(
    typeof service.get(code`container_name`) === 'string'
      ? (service.get(code`container_name`) as string)
      : undefined,
    image,
  );
  const root: YamlMap = new Map();
  root.set(code`services`, new Map([[name, ordered]]));
  if (context.volumes.size > 0) root.set(code`volumes`, context.volumes);
  if (context.networks.size > 0) root.set(code`networks`, context.networks);
  if (words.slice(2).some((word) => word.includes('$'))) context.notes.push(s.dollarNote);
  return { output: toYaml(root), notes: [...new Set(context.notes)] };
}
