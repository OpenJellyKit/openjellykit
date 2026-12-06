import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/docker-run-to-compose', {
  direction: 'Direction',
  toCompose: 'docker run → Compose',
  toRun: 'Compose → docker run',
  inputLabel: 'Input',
  inputPlaceholder:
    'Paste a docker run command, or a docker-compose.yml to turn back into commands',
  outputLabel: 'Result',
  sample: `docker run -d --name web \\
  --restart unless-stopped \\
  -p 8080:80 -p 127.0.0.1:8443:443/tcp \\
  -e TZ=Europe/Berlin -e "GREETING=Hello, world" \\
  --env-file ./web.env \\
  -v site-data:/usr/share/nginx/html:ro \\
  -v ./nginx.conf:/etc/nginx/nginx.conf \\
  --network frontend \\
  --health-cmd "curl -f http://localhost/ || exit 1" --health-interval 30s \\
  --memory 512m --cpus 1.5 \\
  nginx:1.27-alpine nginx -g "daemon off;"`,
  notDockerRun:
    'This does not look like a docker run command. Start with docker run, then its options and an image.',
  noImage: 'No image was found. docker run needs an image name after its options.',
  missingValue: (option: string) => `${option} needs a value after it.`,
  badMount: (value: string) =>
    `“${value}” is not a --mount value this tool can read. Use key=value pairs such as type=bind,source=./data,target=/data.`,
  detachNote: 'Left out -d: start the service in the background with docker compose up -d.',
  removeNote: 'Left out --rm: docker compose down removes the containers it created.',
  unsupported: (option: string) =>
    `${option} has no direct Compose equivalent here and was left out. Add it by hand if you need it.`,
  dollarNote:
    'A value contains $. Compose fills in $NAME from the environment when it starts; write $$ where you mean a literal dollar sign.',
  notYaml: 'This is not valid YAML, so it could not be read as a Compose file.',
  atLine: (line: number, reason: string) => `Line ${line}: ${reason}`,
  noServices: 'This YAML has no services section, so there is nothing to convert.',
  noImageFor: (service: string) =>
    `The service “${service}” has no image. docker run needs one, and build: cannot be converted.`,
  unsupportedKey: (service: string, key: string) =>
    `${key} in “${service}” has no docker run equivalent and was left out.`,
  durationNote: (service: string, value: string) =>
    `stop_grace_period “${value}” in “${service}” is not a duration this tool can read, so it was left out.`,
});
