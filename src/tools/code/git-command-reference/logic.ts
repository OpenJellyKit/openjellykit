import { COMMANDS, GROUPS, type Command, type GroupId } from './commands';

export type GroupFilter = GroupId | 'all';

/** Words people use for a task that the commands' own wording may not contain. */
const SYNONYMS: Readonly<Record<string, string>> = {
  delete: 'remove',
  remove: 'delete',
  undo: 'reset',
  discard: 'restore',
  uncommit: 'head~1',
  unstage: 'unstage',
  rename: 'rename',
  copy: 'clone',
  download: 'fetch',
  upload: 'push',
  publish: 'push',
  save: 'commit',
  shelve: 'stash',
  squash: 'squash',
  history: 'log',
  conflict: 'abort',
};

function normalise(text: string): string {
  return text.toLowerCase().normalize('NFKC');
}

/**
 * Commands in the chosen task group whose command, summary or group name
 * contain every word of the query. A word also matches through a common
 * synonym ("delete" finds "remove"), and a leading "git" is ignored.
 */
export function searchCommands(
  query: string,
  group: GroupFilter = 'all',
  commands: readonly Command[] = COMMANDS,
): Command[] {
  const words = normalise(query).split(/\s+/).filter(Boolean);
  if (words[0] === 'git') words.shift();
  const labels = new Map(GROUPS.map((entry) => [entry.id, entry.label]));
  return commands.filter((command) => {
    if (group !== 'all' && command.group !== group) return false;
    const haystack = normalise(
      `${command.command} ${command.summary} ${labels.get(command.group) ?? ''}`,
    );
    return words.every((word) => {
      if (haystack.includes(word)) return true;
      const synonym = Object.hasOwn(SYNONYMS, word) ? SYNONYMS[word] : undefined;
      return synonym !== undefined && haystack.includes(synonym);
    });
  });
}

/** The commands grouped in the catalogue's order, leaving out empty groups. */
export function groupCommands(
  commands: readonly Command[],
): { id: GroupId; label: string; commands: Command[] }[] {
  return GROUPS.map((group) => ({
    ...group,
    commands: commands.filter((command) => command.group === group.id),
  })).filter((group) => group.commands.length > 0);
}

/**
 * Whether a task group's section is open. Each group is a collapsed section, so the page does not
 * build every entry at once: the first group is open, and while a search or a chosen task narrows
 * the list every group with a match is, so a match is never hidden behind a closed section. A
 * group the person opened or closed (`toggled`) stays as they left it.
 */
export function groupOpen(index: number, narrowed: boolean, toggled?: boolean): boolean {
  return toggled ?? (narrowed || index === 0);
}
