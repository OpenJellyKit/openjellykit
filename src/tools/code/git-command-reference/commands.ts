import { code } from '@/lib/strings';
import { s } from './strings';

export type GroupId =
  'start' | 'config' | 'save' | 'history' | 'branch' | 'remote' | 'undo' | 'stash' | 'tag';

export type Caution = 'rewrites' | 'destructive';

export type Command = {
  group: GroupId;
  command: string;
  summary: string;
  caution?: Caution;
};

export const GROUPS: readonly { id: GroupId; label: string }[] = [
  { id: 'start', label: s.gStart },
  { id: 'config', label: s.gConfig },
  { id: 'save', label: s.gSave },
  { id: 'history', label: s.gHistory },
  { id: 'branch', label: s.gBranch },
  { id: 'remote', label: s.gRemote },
  { id: 'undo', label: s.gUndo },
  { id: 'stash', label: s.gStash },
  { id: 'tag', label: s.gTag },
];

/** Everyday git, worded for this tool. Placeholders are in angle brackets. */
export const COMMANDS: readonly Command[] = [
  { group: 'start', command: code`git init`, summary: s.init },
  { group: 'start', command: code`git clone <url>`, summary: s.clone },
  { group: 'start', command: code`git clone --depth 1 <url>`, summary: s.cloneShallow },

  { group: 'config', command: code`git config --global user.name "<name>"`, summary: s.userName },
  { group: 'config', command: code`git config --global user.email <email>`, summary: s.userEmail },
  {
    group: 'config',
    command: code`git config --global init.defaultBranch main`,
    summary: s.defaultBranch,
  },
  { group: 'config', command: code`git config --list --show-origin`, summary: s.configList },
  {
    group: 'config',
    command: code`git config --global core.excludesFile ~/.gitignore_global`,
    summary: s.globalIgnore,
  },

  { group: 'save', command: code`git status`, summary: s.status },
  { group: 'save', command: code`git add <file>`, summary: s.add },
  { group: 'save', command: code`git add -A`, summary: s.addAll },
  { group: 'save', command: code`git add -p`, summary: s.addPatch },
  { group: 'save', command: code`git commit -m "<message>"`, summary: s.commit },
  { group: 'save', command: code`git commit -am "<message>"`, summary: s.commitAll },
  { group: 'save', command: code`git diff`, summary: s.diff },
  { group: 'save', command: code`git diff --staged`, summary: s.diffStaged },
  { group: 'save', command: code`git rm --cached <file>`, summary: s.rmCached },
  { group: 'save', command: code`git mv <old> <new>`, summary: s.mv },

  { group: 'history', command: code`git log --oneline --graph --all`, summary: s.logGraph },
  { group: 'history', command: code`git log --follow -p <file>`, summary: s.logFile },
  { group: 'history', command: code`git show <commit>`, summary: s.show },
  { group: 'history', command: code`git blame <file>`, summary: s.blame },
  { group: 'history', command: code`git log -S "<text>"`, summary: s.logSearch },
  { group: 'history', command: code`git log main..HEAD --oneline`, summary: s.logRange },
  { group: 'history', command: code`git reflog`, summary: s.reflog },

  { group: 'branch', command: code`git branch`, summary: s.branchList },
  { group: 'branch', command: code`git switch -c <branch>`, summary: s.switchCreate },
  { group: 'branch', command: code`git switch <branch>`, summary: s.switchTo },
  { group: 'branch', command: code`git switch -`, summary: s.switchBack },
  { group: 'branch', command: code`git merge <branch>`, summary: s.merge },
  { group: 'branch', command: code`git rebase <branch>`, summary: s.rebase, caution: 'rewrites' },
  {
    group: 'branch',
    command: code`git rebase -i HEAD~<n>`,
    summary: s.rebaseInteractive,
    caution: 'rewrites',
  },
  { group: 'branch', command: code`git branch -d <branch>`, summary: s.branchDelete },
  { group: 'branch', command: code`git branch -m <new-name>`, summary: s.branchRename },
  { group: 'branch', command: code`git cherry-pick <commit>`, summary: s.cherryPick },

  { group: 'remote', command: code`git remote -v`, summary: s.remoteList },
  { group: 'remote', command: code`git remote add origin <url>`, summary: s.remoteAdd },
  { group: 'remote', command: code`git fetch --prune`, summary: s.fetch },
  { group: 'remote', command: code`git pull`, summary: s.pull },
  { group: 'remote', command: code`git pull --rebase`, summary: s.pullRebase },
  { group: 'remote', command: code`git push -u origin <branch>`, summary: s.pushNew },
  { group: 'remote', command: code`git push`, summary: s.push },
  {
    group: 'remote',
    command: code`git push --force-with-lease`,
    summary: s.forceLease,
    caution: 'rewrites',
  },
  { group: 'remote', command: code`git push origin --delete <branch>`, summary: s.pushDelete },

  { group: 'undo', command: code`git restore <file>`, summary: s.restore, caution: 'destructive' },
  { group: 'undo', command: code`git restore --staged <file>`, summary: s.unstage },
  { group: 'undo', command: code`git commit --amend`, summary: s.amend, caution: 'rewrites' },
  {
    group: 'undo',
    command: code`git reset --soft HEAD~1`,
    summary: s.resetSoft,
    caution: 'rewrites',
  },
  { group: 'undo', command: code`git reset HEAD~1`, summary: s.resetMixed, caution: 'rewrites' },
  {
    group: 'undo',
    command: code`git reset --hard HEAD~1`,
    summary: s.resetHard,
    caution: 'destructive',
  },
  { group: 'undo', command: code`git revert <commit>`, summary: s.revert },
  {
    group: 'undo',
    command: code`git reset --hard ORIG_HEAD`,
    summary: s.origHead,
    caution: 'destructive',
  },
  { group: 'undo', command: code`git branch <rescue-branch> <hash>`, summary: s.recover },
  {
    group: 'undo',
    command: code`git branch <new-branch> && git reset --hard HEAD~1`,
    summary: s.wrongBranch,
    caution: 'destructive',
  },
  {
    group: 'undo',
    command: code`git fetch && git reset --hard @{u}`,
    summary: s.matchRemote,
    caution: 'destructive',
  },
  { group: 'undo', command: code`git clean -nd`, summary: s.cleanPreview },
  { group: 'undo', command: code`git clean -fd`, summary: s.clean, caution: 'destructive' },
  { group: 'undo', command: code`git merge --abort`, summary: s.mergeAbort },
  { group: 'undo', command: code`git rebase --abort`, summary: s.rebaseAbort },

  { group: 'stash', command: code`git stash push -m "<note>"`, summary: s.stashPush },
  { group: 'stash', command: code`git stash push -u`, summary: s.stashUntracked },
  { group: 'stash', command: code`git stash list`, summary: s.stashList },
  { group: 'stash', command: code`git stash pop`, summary: s.stashPop },
  { group: 'stash', command: code`git stash apply stash@{<n>}`, summary: s.stashApply },

  { group: 'tag', command: code`git tag -a v<version> -m "<message>"`, summary: s.tagAnnotated },
  { group: 'tag', command: code`git push origin v<version>`, summary: s.tagPush },
  { group: 'tag', command: code`git tag --list "v1.*"`, summary: s.tagList },
  {
    group: 'tag',
    command: code`git tag -d v<version> && git push origin --delete v<version>`,
    summary: s.tagDelete,
  },
];
