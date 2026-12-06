import { quoteShell, splitCommand } from '@/engines/curl-command';
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { code } from '@/lib/strings';
import { s } from './strings';

const loadYaml = lazyLib(() => import('js-yaml'));

export const MAX_YAML_DEPTH = 100;

type Record_ = Record<string, unknown>;

function isRecord(value: unknown): value is Record_ {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
}

function texts(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(text).filter((item) => item !== undefined);
  const single = text(value);
  return single === undefined ? [] : [single];
}

/** Compose writes many settings as either a list of "k=v" or a mapping; docker run wants "k=v". */
function pairs(value: unknown, separator: string): string[] {
  if (isRecord(value)) {
    return Object.entries(value).map(([key, item]) =>
      item === null || item === undefined ? key : `${key}${separator}${text(item) ?? ''}`,
    );
  }
  return texts(value);
}

function portSpec(value: unknown): string | undefined {
  if (!isRecord(value)) return text(value);
  const target = text(value.target);
  if (target === undefined) return undefined;
  const published = text(value.published);
  const host = text(value.host_ip);
  const protocol = text(value.protocol);
  let spec = target;
  if (published !== undefined) spec = `${published}:${spec}`;
  if (host !== undefined) spec = `${host}:${published ?? ''}:${target}`;
  return protocol && protocol !== 'tcp' ? `${spec}/${protocol}` : spec;
}

function mountSpec(value: Record_, volumeNames: Map<string, string>): string {
  const parts: string[] = [];
  const type = text(value.type) ?? code`volume`;
  parts.push(code`type=${type}`);
  let source = text(value.source);
  if (source !== undefined && type === 'volume') source = volumeNames.get(source) ?? source;
  if (source !== undefined) parts.push(code`source=${source}`);
  const target = text(value.target);
  if (target !== undefined) parts.push(code`target=${target}`);
  if (value.read_only === true) parts.push(code`readonly`);
  return parts.join(',');
}

function volumeSpec(value: string, volumeNames: Map<string, string>): string {
  const [source = '', ...rest] = value.split(':');
  const real = volumeNames.get(source);
  return real !== undefined && rest.length > 0 ? [real, ...rest].join(':') : value;
}

/** "1m30s" → 90. Returns undefined for anything that is not a plain duration. */
export function durationSeconds(value: string): number | undefined {
  if (/^\d+$/.test(value)) return Number(value);
  const match = /^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:(\d+)s)?$/.exec(value);
  if (!match || value === '') return undefined;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

/** The words a Compose command or entrypoint stands for: a list as it is, a string split as a shell would. */
function words(value: unknown): string[] {
  if (Array.isArray(value)) return texts(value);
  const single = text(value);
  return single === undefined ? [] : splitCommand(single).words;
}

const KNOWN = new Set(
  code`image container_name command entrypoint restart ports expose environment env_file volumes tmpfs working_dir user hostname domainname network_mode networks labels extra_hosts dns dns_search dns_opt cap_add cap_drop devices security_opt group_add links volumes_from sysctls logging ulimits mem_limit mem_reservation memswap_limit cpus cpu_shares cpuset shm_size pids_limit platform pull_policy stop_signal stop_grace_period healthcheck ipc pid userns_mode uts runtime mac_address cgroup_parent cgroup isolation storage_opt stdin_open tty privileged read_only init oom_kill_disable`.split(
    ' ',
  ),
);

type Option = [string, string?];

function serviceToRun(
  name: string,
  service: Record_,
  volumeNames: Map<string, string>,
  networkNames: Map<string, string>,
  notes: string[],
): string {
  const image = text(service.image);
  if (image === undefined) throw new ToolError(s.noImageFor(name));
  const options: Option[] = [[code`-d`]];
  const add = (option: string, value?: unknown) => {
    const item = text(value);
    if (item !== undefined) options.push([option, item]);
  };
  const addAll = (option: string, values: string[]) => {
    for (const value of values) options.push([option, value]);
  };
  const flagIf = (option: string, value: unknown) => {
    if (value === true) options.push([option]);
  };

  add(code`--name`, service.container_name);
  add(code`--restart`, service.restart);
  addAll(
    code`-p`,
    (Array.isArray(service.ports) ? service.ports : [])
      .map(portSpec)
      .filter((p) => p !== undefined),
  );
  addAll(code`--expose`, texts(service.expose));
  addAll(code`-e`, pairs(service.environment, '='));
  addAll(
    code`--env-file`,
    (Array.isArray(service.env_file) ? service.env_file : [service.env_file])
      .map((item) => (isRecord(item) ? text(item.path) : text(item)))
      .filter((item) => item !== undefined),
  );
  for (const item of Array.isArray(service.volumes) ? service.volumes : []) {
    if (isRecord(item)) options.push([code`--mount`, mountSpec(item, volumeNames)]);
    else if (text(item) !== undefined)
      options.push([code`-v`, volumeSpec(text(item) ?? '', volumeNames)]);
  }
  addAll(code`--tmpfs`, texts(service.tmpfs));
  add(code`-w`, service.working_dir);
  add(code`-u`, service.user);
  add(code`-h`, service.hostname);
  add(code`--domainname`, service.domainname);
  add(code`--network`, service.network_mode);
  const networks = Array.isArray(service.networks)
    ? texts(service.networks)
    : isRecord(service.networks)
      ? Object.keys(service.networks)
      : [];
  addAll(
    code`--network`,
    networks.map((network) => networkNames.get(network) ?? network),
  );
  addAll(code`-l`, pairs(service.labels, '='));
  addAll(
    code`--add-host`,
    pairs(service.extra_hosts, ':').map((host) => host.replace('=', ':')),
  );
  addAll(code`--dns`, texts(service.dns));
  addAll(code`--dns-search`, texts(service.dns_search));
  addAll(code`--dns-option`, texts(service.dns_opt));
  addAll(code`--cap-add`, texts(service.cap_add));
  addAll(code`--cap-drop`, texts(service.cap_drop));
  addAll(code`--device`, texts(service.devices));
  addAll(code`--security-opt`, texts(service.security_opt));
  addAll(code`--group-add`, texts(service.group_add));
  addAll(code`--link`, texts(service.links));
  addAll(code`--volumes-from`, texts(service.volumes_from));
  addAll(code`--sysctl`, pairs(service.sysctls, '='));
  addAll(code`--storage-opt`, pairs(service.storage_opt, '='));
  if (isRecord(service.logging)) {
    add(code`--log-driver`, service.logging.driver);
    addAll(code`--log-opt`, pairs(service.logging.options, '='));
  }
  if (isRecord(service.ulimits)) {
    for (const [limit, value] of Object.entries(service.ulimits)) {
      if (isRecord(value)) {
        options.push([
          code`--ulimit`,
          `${limit}=${text(value.soft) ?? ''}:${text(value.hard) ?? ''}`,
        ]);
      } else if (text(value) !== undefined) {
        options.push([code`--ulimit`, `${limit}=${text(value) ?? ''}`]);
      }
    }
  }
  add(code`-m`, service.mem_limit);
  add(code`--memory-reservation`, service.mem_reservation);
  add(code`--memory-swap`, service.memswap_limit);
  add(code`--cpus`, service.cpus);
  add(code`--cpu-shares`, service.cpu_shares);
  add(code`--cpuset-cpus`, service.cpuset);
  add(code`--shm-size`, service.shm_size);
  add(code`--pids-limit`, service.pids_limit);
  add(code`--platform`, service.platform);
  add(code`--pull`, service.pull_policy);
  add(code`--stop-signal`, service.stop_signal);
  const grace = text(service.stop_grace_period);
  if (grace !== undefined) {
    const seconds = durationSeconds(grace);
    if (seconds === undefined) notes.push(s.durationNote(name, grace));
    else options.push([code`--stop-timeout`, String(seconds)]);
  }
  if (isRecord(service.healthcheck)) {
    const check = service.healthcheck;
    const test = check.test;
    if (check.disable === true || (Array.isArray(test) && test[0] === 'NONE')) {
      options.push([code`--no-healthcheck`]);
    } else {
      if (Array.isArray(test)) {
        const [kind, ...rest] = texts(test);
        if (kind === 'CMD-SHELL') add(code`--health-cmd`, rest.join(' '));
        else if (kind === 'CMD') add(code`--health-cmd`, rest.map(quoteShell).join(' '));
      } else {
        add(code`--health-cmd`, test);
      }
      add(code`--health-interval`, check.interval);
      add(code`--health-timeout`, check.timeout);
      add(code`--health-retries`, check.retries);
      add(code`--health-start-period`, check.start_period);
      add(code`--health-start-interval`, check.start_interval);
    }
  }
  add(code`--ipc`, service.ipc);
  add(code`--pid`, service.pid);
  add(code`--userns`, service.userns_mode);
  add(code`--uts`, service.uts);
  add(code`--runtime`, service.runtime);
  add(code`--mac-address`, service.mac_address);
  add(code`--cgroup-parent`, service.cgroup_parent);
  add(code`--cgroupns`, service.cgroup);
  add(code`--isolation`, service.isolation);
  flagIf(code`-i`, service.stdin_open);
  flagIf(code`-t`, service.tty);
  flagIf(code`--privileged`, service.privileged);
  flagIf(code`--read-only`, service.read_only);
  flagIf(code`--init`, service.init);
  flagIf(code`--oom-kill-disable`, service.oom_kill_disable);

  const entrypoint = words(service.entrypoint);
  const [executable, ...entryArgs] = entrypoint;
  if (executable !== undefined) options.push([code`--entrypoint`, executable]);
  const args = [...entryArgs, ...words(service.command)];

  for (const key of Object.keys(service)) {
    if (!KNOWN.has(key) && !key.startsWith('x-')) notes.push(s.unsupportedKey(name, key));
  }

  const lines = [code`docker run`];
  for (const [option, value] of options) {
    lines.push(value === undefined ? option : `${option} ${quoteShell(value)}`);
  }
  lines.push([image, ...args].map(quoteShell).join(' '));
  return lines.join(' \\\n  ');
}

function nameMap(section: unknown): Map<string, string> {
  const names = new Map<string, string>();
  if (!isRecord(section)) return names;
  for (const [key, value] of Object.entries(section)) {
    const real = isRecord(value) ? text(value.name) : undefined;
    if (real !== undefined) names.set(key, real);
  }
  return names;
}

/** Reads a Compose file and writes one docker run command per service. */
export async function composeToDockerRun(
  input: string,
): Promise<{ output: string; notes: string[] }> {
  const yaml = await loadYaml();
  let document: unknown;
  try {
    document = yaml.load(input, {
      maxDepth: MAX_YAML_DEPTH,
      schema: yaml.CORE_SCHEMA.withTags(yaml.mergeTag),
    });
  } catch (error) {
    const mark = (error as { mark?: { line?: number } } | null)?.mark;
    const reason = (error as { reason?: unknown } | null)?.reason;
    const detail =
      typeof mark?.line === 'number' && typeof reason === 'string'
        ? s.atLine(mark.line + 1, reason)
        : undefined;
    throw new ToolError(s.notYaml, { detail, cause: error });
  }
  if (!isRecord(document) || !isRecord(document.services)) throw new ToolError(s.noServices);
  const services = Object.entries(document.services).filter(([, value]) => isRecord(value));
  if (services.length === 0) throw new ToolError(s.noServices);
  const volumeNames = nameMap(document.volumes);
  const networkNames = nameMap(document.networks);
  const notes: string[] = [];
  const commands = services.map(([name, service]) =>
    serviceToRun(name, service as Record_, volumeNames, networkNames, notes),
  );
  return { output: `${commands.join('\n\n')}\n`, notes };
}
