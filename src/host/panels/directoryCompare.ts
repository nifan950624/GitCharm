import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import type { GitService } from '../git/GitService';
import { pairDirectoryFiles, type PathPair } from '../git/pairPaths';
import type { BranchDiffFile, BranchDiffGroup } from './WorkingTreeDiffPanel';
import { closeLabeledDiffs, showPreparedDirDiff, showPreparedFileDiff } from './WorkingTreeDiffPanel';
import { pickRefQuickPick } from '../utils/refPicker';
import { showGitError } from '../utils/gitErrorUtils';

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/** One side of a directory comparison. An empty `ref` is the working tree. An empty `path` is the repository root. */
export interface DiffSide {
  ref: string;
  path: string;
  label: string;
}

export interface DirectoryCompare {
  repoId: string;
  left: DiffSide;
  right: DiffSide;
}

function gitUri(rootPath: string, ref: string, filePath: string): vscode.Uri {
  const fileUri = vscode.Uri.file(path.join(rootPath, filePath || 'empty'));
  return vscode.Uri.from({ scheme: 'git', path: fileUri.path, query: JSON.stringify({ path: fileUri.fsPath, ref }) });
}

function sideUri(repo: GitService, ref: string, filePath: string | undefined): vscode.Uri {
  if (!filePath) return gitUri(repo.rootPath, EMPTY_TREE, 'empty');
  if (!ref) return vscode.Uri.file(path.join(repo.rootPath, filePath));
  return gitUri(repo.rootPath, ref, filePath);
}

export function directoryDiffTitle(left: DiffSide, right: DiffSide): string {
  const place = (side: DiffSide) => `${side.label}:${side.path || '.'}`;
  return vscode.l10n.t('{0} ↔ {1}', place(left), place(right));
}

export function pairedDiffTitle(file: { path: string; leftPath?: string; rightPath?: string }, left: DiffSide, right: DiffSide): string {
  const shown = file.leftPath && file.rightPath && file.leftPath !== file.rightPath
    ? `${file.leftPath} → ${file.rightPath}`
    : file.path;
  return vscode.l10n.t('{0} ({1} ↔ {2})', shown, left.label, right.label);
}

/**
 * A branch against the working tree at the repository root is git's own diff.
 * Any other pair is compared as two directories.
 */
export async function loadComparedFiles(repo: GitService, left: DiffSide, right: DiffSide): Promise<BranchDiffFile[] | null> {
  if (left.ref && !right.ref && !left.path && !right.path) {
    try {
      await repo.resolveRef(left.ref);
      return (await repo.getRefVsWorkingTreeFiles(left.ref, '')).filter(file => file.status !== 'U');
    } catch (e: unknown) {
      showGitError('diffWithWorkingTree', e);
      return null;
    }
  }
  return openDirectoryComparison(repo, { left, right });
}

/** Files that differ between the two directories. Identical relative paths with the same blob are left out. */
export async function loadDirectoryComparison(repo: GitService, left: DiffSide, right: DiffSide): Promise<BranchDiffFile[]> {
  const [leftBlobs, rightBlobs] = await Promise.all([
    repo.listFilesWithBlobs(left.ref, left.path),
    repo.listFilesWithBlobs(right.ref, right.path),
  ]);
  return pairDirectoryFiles([...leftBlobs.keys()], [...rightBlobs.keys()], left.path, right.path)
    .filter(file => {
      if (file.status !== 'M' || !file.leftPath || !file.rightPath) return true;
      return leftBlobs.get(file.leftPath) !== rightBlobs.get(file.rightPath);
    })
    .map(toBranchFile);
}

export function directoryGroup(repoId: string, left: DiffSide, right: DiffSide, files: BranchDiffFile[]): BranchDiffGroup {
  return {
    repoId,
    ref: left.ref || right.ref || 'HEAD',
    files,
    pathCompare: {
      leftRef: left.ref,
      rightRef: right.ref,
      leftLabel: left.label,
      rightLabel: right.label,
      leftRoot: left.path,
      rightRoot: right.path,
    },
  };
}

function toBranchFile(pair: PathPair): BranchDiffFile {
  return { path: pair.path, status: pair.status, oldPath: pair.oldPath, leftPath: pair.leftPath, rightPath: pair.rightPath };
}

function endsOf(repo: GitService, left: DiffSide, right: DiffSide, file: BranchDiffFile): { original: vscode.Uri; modified: vscode.Uri; title: string } {
  return {
    original: sideUri(repo, left.ref, file.leftPath),
    modified: sideUri(repo, right.ref, file.rightPath),
    title: pairedDiffTitle(file, left, right),
  };
}

export async function showPairedFileDiff(repo: GitService, left: DiffSide, right: DiffSide, file: BranchDiffFile): Promise<void> {
  const diff = endsOf(repo, left, right, file);
  await showPreparedFileDiff(repo, file.path, diff.original, diff.modified, diff.title);
}

export async function showPairedDirDiff(repo: GitService, left: DiffSide, right: DiffSide, dirPath: string, files: BranchDiffFile[]): Promise<void> {
  if (files.length === 1) {
    await showPairedFileDiff(repo, left, right, files[0]);
    return;
  }
  const resources = files.map(file => {
    const diff = endsOf(repo, left, right, file);
    const label = vscode.Uri.file(path.join(repo.rootPath, file.path));
    return [label, diff.original, diff.modified] as [vscode.Uri, vscode.Uri, vscode.Uri];
  });
  await showPreparedDirDiff(dirPath, directoryDiffTitle(left, right), resources);
}

/** Writes the left side onto the working tree at the right-hand paths. The right side must be the working tree. */
export async function applyDirectoryFiles(repo: GitService, left: DiffSide, right: DiffSide, files: BranchDiffFile[], targetPath: string): Promise<boolean> {
  if (right.ref !== '' || files.length === 0) return false;
  const replace = vscode.l10n.t('Get from Branch');
  const prompt = files.length === 1
    ? vscode.l10n.t('Update "{0}" to match "{1}"? Changes to this file in the working tree will be lost.', files[0].path, left.label)
    : vscode.l10n.t('Update {0} files under "{1}" to match "{2}"? Changes to these files in the working tree will be lost.', files.length, targetPath || '.', left.label);
  const choice = await vscode.window.showWarningMessage(prompt, { modal: true }, replace);
  if (choice !== replace) return false;
  for (const file of files) {
    if (file.leftPath) await repo.copyFileToWorktree(left.ref, file.leftPath, file.rightPath ?? file.path);
    else await repo.removeWorktreePath(file.path);
  }
  const titles = [directoryDiffTitle(left, right), ...files.map(file => pairedDiffTitle(file, left, right))];
  await closeLabeledDiffs(titles);
  return true;
}

function cleanDir(value: string): string {
  return value.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+|\/+$/g, '');
}

function repoRelative(root: string, folder: string): string | undefined {
  const relative = path.relative(root, folder);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return undefined;
  return cleanDir(relative);
}

type DirectoryChoice = vscode.QuickPickItem & { action: 'use' | 'browse' | 'type'; path: string };

async function browseRepoPath(repo: GitService, title: string, prefill: string, kind: 'directory' | 'file'): Promise<string | undefined> {
  const candidate = path.join(repo.rootPath, prefill);
  const start = fs.existsSync(candidate) ? candidate : repo.rootPath;
  const picked = await vscode.window.showOpenDialog({
    title,
    defaultUri: vscode.Uri.file(start),
    canSelectFiles: kind === 'file',
    canSelectFolders: kind === 'directory',
    canSelectMany: false,
    openLabel: kind === 'directory' ? vscode.l10n.t('Select Directory') : vscode.l10n.t('Select File'),
  });
  if (!picked || picked.length === 0) return undefined;
  const relative = repoRelative(repo.rootPath, picked[0].fsPath);
  if (relative === undefined) {
    const message = kind === 'directory'
      ? vscode.l10n.t('The selected folder is outside this repository.')
      : vscode.l10n.t('The selected file is outside this repository.');
    vscode.window.showErrorMessage(message);
    return undefined;
  }
  return relative;
}

async function askRepoPath(
  repo: GitService,
  ref: string,
  title: string,
  prefill: string,
  sideLabel: string,
  kind: 'directory' | 'file',
): Promise<string | undefined> {
  const suggested = cleanDir(prefill);
  let paths: string[] = [];
  try {
    paths = kind === 'directory' ? await repo.listDirectories(ref) : await repo.listFilePaths(ref);
  } catch (e: unknown) {
    showGitError('diffWithWorkingTree', e);
  }
  const items: DirectoryChoice[] = [];
  if (kind === 'directory') items.push({ label: `$(repo) ${vscode.l10n.t('Whole repository')}`, action: 'use', path: '' });
  items.push(
    { label: `$(folder-opened) ${vscode.l10n.t('Browse…')}`, action: 'browse', path: '' },
    { label: `$(edit) ${vscode.l10n.t('Type a path…')}`, action: 'type', path: '' },
  );
  const icon = kind === 'directory' ? 'folder' : 'file';
  if (suggested) items.unshift({ label: `$(${icon}) ${suggested}`, description: sideLabel, action: 'use', path: suggested });
  const listed = paths.filter(item => item !== suggested);
  if (listed.length > 0) items.push({ label: '', kind: vscode.QuickPickItemKind.Separator, action: 'use', path: '' });
  for (const item of listed) items.push({ label: `$(${icon}) ${item}`, action: 'use', path: item });
  const placeHolder = kind === 'directory'
    ? vscode.l10n.t('Directory on {0}', sideLabel)
    : vscode.l10n.t('File on {0}', sideLabel);

  for (;;) {
    const picked = await vscode.window.showQuickPick(items, {
      title,
      placeHolder,
      ignoreFocusOut: true,
      matchOnDescription: true,
    });
    if (!picked) return undefined;
    if (picked.action === 'use') {
      if (kind === 'file' && !picked.path) continue;
      return picked.path;
    }
    if (picked.action === 'type') {
      const typed = await vscode.window.showInputBox({
        title,
        value: suggested,
        prompt: kind === 'directory'
          ? vscode.l10n.t('Directory on {0}. Leave empty for the whole repository.', sideLabel)
          : vscode.l10n.t('File on {0}', sideLabel),
        ignoreFocusOut: true,
      });
      if (typed === undefined) continue;
      const cleaned = cleanDir(typed);
      if (kind === 'file' && !cleaned) continue;
      return cleaned;
    }
    const browsed = await browseRepoPath(repo, title, suggested, kind);
    if (browsed === undefined) continue;
    if (kind === 'file' && !browsed) continue;
    return browsed;
  }
}

export async function pickCompareDirectory(repo: GitService, ref: string, label: string, current: string): Promise<string | undefined> {
  return askDirectory(repo, ref, vscode.l10n.t('Compare directories'), current, label);
}

async function askDirectory(repo: GitService, ref: string, title: string, prefill: string, sideLabel: string): Promise<string | undefined> {
  return askRepoPath(repo, ref, title, prefill, sideLabel, 'directory');
}

async function askFile(repo: GitService, ref: string, title: string, prefill: string, sideLabel: string): Promise<string | undefined> {
  return askRepoPath(repo, ref, title, prefill, sideLabel, 'file');
}

/** The clicked explorer path stays on the working tree. This asks for the other branch and path. */
export async function promptCompareTarget(repo: GitService, clickedPath: string, directory: boolean): Promise<DiffSide | undefined> {
  const title = vscode.l10n.t('Compare Directory or File');
  const place = clickedPath || '.';
  const other = await vscode.window.showQuickPick(
    [
      { label: vscode.l10n.t('Working Tree'), description: vscode.l10n.t('Include uncommitted changes'), ref: '' },
      { label: vscode.l10n.t('Another branch or tag…'), ref: 'pick' },
    ],
    { title, placeHolder: vscode.l10n.t('Compare "{0}" with', place), ignoreFocusOut: true },
  );
  if (!other) return undefined;
  let ref = '';
  let label = vscode.l10n.t('Working Tree');
  if (other.ref === 'pick') {
    const picked = await pickRefQuickPick(repo, { placeHolder: vscode.l10n.t('Compare "{0}" with', place), title });
    if (!picked) return undefined;
    ref = picked;
    label = picked;
  }
  const targetPath = directory
    ? await askDirectory(repo, ref, title, clickedPath, label)
    : await askFile(repo, ref, title, clickedPath, label);
  if (targetPath === undefined) return undefined;
  return { ref, path: targetPath, label };
}

/** Asks for both directories and the other side. `preset.leftPath` skips nothing: the path is shown so it can be edited. */
export async function promptDirectoryComparison(
  repo: GitService,
  preset: { leftRef: string; leftLabel: string; leftPath: string },
): Promise<{ left: DiffSide; right: DiffSide } | undefined> {
  const title = vscode.l10n.t('Compare directories');
  const leftPath = await askDirectory(repo, preset.leftRef, title, preset.leftPath, preset.leftLabel);
  if (leftPath === undefined) return undefined;
  const other = await vscode.window.showQuickPick(
    [
      { label: vscode.l10n.t('Working Tree'), description: vscode.l10n.t('Include uncommitted changes'), ref: '' },
      { label: vscode.l10n.t('Another branch or tag…'), ref: 'pick' },
    ],
    { title, placeHolder: vscode.l10n.t('Compare "{0}" with', preset.leftLabel), ignoreFocusOut: true },
  );
  if (!other) return undefined;
  let rightRef = '';
  let rightLabel = vscode.l10n.t('Working Tree');
  if (other.ref === 'pick') {
    const picked = await pickRefQuickPick(repo, { placeHolder: vscode.l10n.t('Compare "{0}" with', preset.leftLabel), title });
    if (!picked) return undefined;
    rightRef = picked;
    rightLabel = picked;
  }
  const rightPath = await askDirectory(repo, rightRef, title, leftPath, rightLabel);
  if (rightPath === undefined) return undefined;
  return {
    left: { ref: preset.leftRef, path: leftPath, label: preset.leftLabel },
    right: { ref: rightRef, path: rightPath, label: rightLabel },
  };
}

export async function openDirectoryComparison(
  repo: GitService,
  sides: { left: DiffSide; right: DiffSide },
): Promise<BranchDiffFile[] | null> {
  try {
    return await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Comparing directories…') },
      () => loadDirectoryComparison(repo, sides.left, sides.right),
    );
  } catch (e: unknown) {
    showGitError('diffWithWorkingTree', e);
    return null;
  }
}
