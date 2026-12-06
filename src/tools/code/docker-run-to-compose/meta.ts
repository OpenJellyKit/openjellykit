import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'docker-run-to-compose',
  category: 'code',
  title: 'Docker Run to Compose Converter',
  description:
    'Turn a docker run command into a docker-compose.yml service, or a Compose file back into docker run commands.',
  intro:
    'A long docker run command from a README is hard to keep and easy to mistype. Paste it here, line continuations and quotes included, and get the equivalent Compose service: ports, environment variables, volumes and mounts, networks, restart policy, healthcheck, resource limits, logging and the command itself, with named volumes and networks declared at the top level.\n\nSwitch the direction to go the other way: each service in a Compose file becomes one docker run command, ready to paste into a shell. Anything that has no equivalent on the other side is listed under the result rather than silently dropped.',
  keywords: [
    'docker compose',
    'compose file',
    'docker-compose.yml',
    'composerize',
    'container',
    'yaml',
    'compose to docker run',
    'decomposerize',
    'podman',
  ],
  related: [
    'data/yaml-json-converter',
    'code/curl-converter',
    'code/chmod-calculator',
    'code/cron-expression-helper',
    'code/gitignore-generator',
  ],
  howItWorks: [
    'The command is split into words the way a POSIX shell would, honouring quotes, escapes and backslash line continuations. Variables such as $HOME are kept as written, not expanded.',
    'Each option is matched against docker run’s own list, including grouped short flags like -dit and values written as --name=web, so the image and the command after it are found reliably.',
    'Named volumes are declared with their exact name so Compose uses the same data, and networks are declared as external because docker run only joins networks that already exist.',
    'In the other direction the Compose file is read as YAML, and each service becomes a docker run -d command with one option per line.',
  ],
  faq: [
    {
      q: 'What happens to -d and --rm?',
      a: 'They describe how a container is started, not what it is, so Compose has no field for them. Run docker compose up -d to start in the background; docker compose down removes the containers.',
    },
    {
      q: 'Why is a $ in my command flagged?',
      a: 'Compose replaces $NAME and ${NAME} with values from the environment when it starts, much as your shell did. If you meant a literal dollar sign, write $$ in the Compose file.',
    },
    {
      q: 'Which Compose settings cannot become docker run options?',
      a: 'Settings about building or ordering services, such as build, depends_on, deploy, profiles, secrets and configs. They are listed under the result so you can deal with them yourself.',
    },
    {
      q: 'Is my configuration sent anywhere?',
      a: 'No. Conversion happens in your browser, so passwords in environment variables never leave your device. Input is limited to 1 MB.',
    },
  ],
  accepts: {
    kinds: ['text/x-shellscript', 'application/yaml'],
    maxFiles: 1,
    action: 'Convert to Compose',
    intent: 'convert',
    relevance: 15,
    text: ['dockerRun', 'yaml'],
  },
  produces: { kinds: ['application/yaml', 'text/x-shellscript'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
