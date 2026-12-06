import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'common-ports-reference',
  category: 'code',
  title: 'Common Ports Reference',
  description:
    'Look up well-known TCP and UDP port numbers by number, range or service name: SSH, HTTPS, databases, mail, VPNs and more.',
  intro:
    'A searchable list of over a hundred port numbers you meet when configuring firewalls, reading logs or debugging a connection: the well-known ports from 7 to 1023, the database, message-queue and container ports used every day, and a few conventions such as 3000 and 8080 for development servers.\n\nType a number, the start of one, a range such as 5000-6000, or a word such as mail, database or vpn. Each entry says whether the service runs over TCP, UDP or both, and what it is for, in plain language.',
  keywords: [
    'port numbers',
    'tcp ports',
    'udp ports',
    'well-known ports',
    'firewall ports',
    'what port does',
    'default port',
    'port lookup',
    'service port list',
  ],
  related: [
    'code/http-status-codes',
    'code/subnet-calculator',
    'code/ip-address-converter',
    'code/http-headers-reference',
    'code/git-command-reference',
  ],
  howItWorks: [
    'A number matches every port that starts with it, so 33 lists 3306 and 3389. Two numbers joined by a hyphen list every port in that range.',
    'Words are matched against the service name and description; with several words, a port must contain them all.',
    'The protocol filter keeps ports used over TCP or UDP; ports used over both stay in either list.',
    'The list is part of the page, so searching works offline and nothing you type is sent anywhere.',
  ],
  faq: [
    {
      q: 'Is this every port number?',
      a: 'No. There are 65,536 ports and thousands of registrations, most of them for software few people use. This list holds the ports people actually look up, chosen for everyday networking, development and operations work.',
    },
    {
      q: 'Does a port number tell me which program is listening?',
      a: 'Only by convention. Any program can listen on any free port, and many services can be moved. To see what is really listening on a machine, ask its operating system, for example with ss, netstat or lsof.',
    },
    {
      q: 'What are well-known, registered and dynamic ports?',
      a: 'Ports 0 to 1023 are well-known and usually need administrator rights to open. 1024 to 49151 are registered ports that applications may reserve with IANA. 49152 to 65535 are dynamic ports, handed out for the client side of connections.',
    },
    {
      q: 'Why are 3000, 5000 and 8000 in the list?',
      a: 'They are not reserved for anything in particular, but so many development servers use them by default that they show up in every developer’s firewall prompts and error messages.',
    },
  ],
});
