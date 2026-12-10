import type { FileStatus } from '../../shared/types';

export const STATUS_COLORS: Record<string, string> = {
  modified:   'var(--vscode-gitDecoration-modifiedResourceForeground)',
  added:      'var(--vscode-gitDecoration-addedResourceForeground)',
  deleted:    'var(--vscode-gitDecoration-deletedResourceForeground)',
  renamed:    'var(--vscode-gitDecoration-renamedResourceForeground, #73c991)',
  copied:     'var(--vscode-gitDecoration-addedResourceForeground)',
  untracked:  'var(--vscode-gitDecoration-untrackedResourceForeground)',
  conflicted: 'var(--vscode-gitDecoration-conflictingResourceForeground)',
  ignored:    'var(--vscode-gitDecoration-ignoredResourceForeground)',
  submodule:  'var(--vscode-gitDecoration-submoduleResourceForeground)',
};

export const STATUS_LETTERS: Record<string, string> = {
  modified: 'M',
  added: 'A',
  deleted: 'D',
  renamed: 'R',
  copied: 'C',
  untracked: 'U',
  conflicted: 'C',
  ignored: 'I',
  submodule: 'S',
};

export function statusColor(status: string): string {
  return STATUS_COLORS[status] ?? 'var(--vscode-foreground)';
}

export function statusLetter(status: string): string {
  return STATUS_LETTERS[status] ?? 'M';
}

/** Collects directory collapse keys (`${keyPrefix}:${dirPath}`) for every ancestor folder of `files`. */
export function collectDirKeys(files: readonly Pick<FileStatus, 'path'>[], keyPrefix: string): string[] {
  const keys: string[] = [];
  for (const f of files) {
    const parts = f.path.split('/');
    for (let i = 1; i < parts.length; i++) {
      keys.push(`${keyPrefix}:${parts.slice(0, i).join('/')}`);
    }
  }
  return keys;
}
