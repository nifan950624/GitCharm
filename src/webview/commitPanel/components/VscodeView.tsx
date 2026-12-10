import React from 'react';
import type { FileStatus, RepoMeta, RepoStatus } from '../../shared/types';
import { useCommitStore, type ViewMode } from '../store/commitStore';
import { sortChanges } from '../changeSort';
import type { IconThemeData } from '../../../host/types/messages';
import { InlineIconBtn } from '../../shared/InlineIconBtn';
import { CountBadge, EmptyChangesNotice, RepoHeaderRow, SectionHeaderBar, SingleRepoHeader } from './CommitHeaderPrimitives';
import { FileGroupContextSlot } from './FileGroupActionSlot';
import { collectDirKeys, statusColor, statusLetter } from './fileStatusMeta';
import { AmendPartition, type AmendGroup } from './AmendPartition';
import { CONFLICTS_SECTION_COLLAPSE_KEY, ConflictsPartition, type ConflictGroup } from './ConflictsPartition';
import { EXCLUDED_SECTION_COLLAPSE_KEY, ExcludedPartition, type ExcludedGroup } from './ExcludedPartition';
import { unchangedSectionState } from './unchangedSection';
import { GenericFileTree } from '../../shared/GenericFileTree';
import * as l10n from '@vscode/l10n';

// ── Types ──────────────────────────────────────────────────────────────────

interface Props {
  /**
   * The workspace has a single repo. Only then the single-repo layout (one top header, no
   * repo groups): a single repo left by "Hide without changes" keeps the multi-repo one.
   */
  workspaceSingleRepo?: boolean;
  repos: RepoStatus[];
  repoMetas: RepoMeta[];
  selectedFile: { repoId: string; path: string } | null;
  ctxFile?: { repoId: string; path: string } | null;
  viewMode: ViewMode;
  isCollapsed: (key: string) => boolean;
  toggleCollapsed: (key: string) => void;
  hasExpandedDirs: (dirKeys: string[]) => boolean;
  setDirsCollapsed: (dirKeys: string[], collapsed: boolean) => void;
  onSelectFile: (file: FileStatus) => void;
  onContextMenu: (e: React.MouseEvent, file: FileStatus, staged: boolean) => void;
  onFolderContextMenu: (e: React.MouseEvent, repoId: string, folderPath: string, files: FileStatus[], staged: boolean) => void;
  onOpenFile: (file: FileStatus) => void;
  onRollback: (files: FileStatus[]) => void;
  onResolveMerge: (file: FileStatus) => void;
  onStageFiles: (repoId: string, paths: string[]) => void;
  onUnstageFiles: (repoId: string, paths: string[]) => void;
  onStageAll: (repoId: string) => void;
  onUnstageAll: (repoId: string) => void;
  onRepoContextMenu: (e: React.MouseEvent, repoId: string, staged: boolean) => void;
  onOpenStagedChanges: (repoId: string) => void;
  onOpenUnstagedChanges: (repoId: string) => void;
  iconTheme?: IconThemeData | null;
  activeFolderPath?: string | null;
  selectedRepos: Set<string>;
  onToggleRepoSelection: (repoId: string) => void;
  onOpenAllChanges?: (repoId: string) => void;
  onMultiSelect?: (file: FileStatus) => void;
  multiSelectedFiles?: FileStatus[];
  /** Files already in the commit being amended, listed above staged and unstaged changes. */
  amendGroups?: AmendGroup[];
}

// ── Repo sub-group ────────────────────────────────────────────────────────

interface RepoSubGroupProps {
  repoStatus: RepoStatus;
  repoName: string;
  repoColor: string;
  staged: boolean;
  isFirst?: boolean;
  /** Suppresses the group's bottom border when it's the last repo group in its section — avoids a dangling border with nothing below to visually merge into. */
  isLast?: boolean;
  files: FileStatus[];
  viewMode: ViewMode;
  selectedFile: { repoId: string; path: string } | null;
  ctxFile?: { repoId: string; path: string } | null;
  iconTheme?: IconThemeData | null;
  isCollapsed: (key: string) => boolean;
  toggleCollapsed: (key: string) => void;
  hasExpandedDirs: (dirKeys: string[]) => boolean;
  setDirsCollapsed: (dirKeys: string[], collapsed: boolean) => void;
  activeFolderPath?: string | null;
  onSelectFile: (file: FileStatus) => void;
  onContextMenu: (e: React.MouseEvent, file: FileStatus) => void;
  onFolderContextMenu: (e: React.MouseEvent, repoId: string, folderPath: string, files: FileStatus[]) => void;
  onOpenFile: (file: FileStatus) => void;
  onRollback: (files: FileStatus[]) => void;
  onResolveMerge: (file: FileStatus) => void;
  onStageFiles: (paths: string[]) => void;
  onUnstageFiles: (paths: string[]) => void;
  onRepoContextMenu: (e: React.MouseEvent) => void;
  onOpenChanges: () => void;
  repoSelected?: boolean;
  onToggleRepoSelection?: () => void;
  singleRepo?: boolean;
  isSubmodule?: boolean;
  submodulePath?: string;
  isWorktree?: boolean;
  mainWorktreePath?: string;
  onMultiSelect?: (file: FileStatus) => void;
  multiSelectedFiles?: FileStatus[];
  /** A repo listed under "Unchanged": just its header — no chevron, nothing to expand. */
  headerOnly?: boolean;
}

function VscodeRepoGroup({ repoStatus, repoName, repoColor, staged, files, viewMode, selectedFile, ctxFile, iconTheme, isCollapsed, toggleCollapsed, hasExpandedDirs, setDirsCollapsed, activeFolderPath, onSelectFile, onContextMenu, onFolderContextMenu, onOpenFile, onRollback, onResolveMerge, onStageFiles, onUnstageFiles, onRepoContextMenu, onOpenChanges, isFirst: _isFirst = false, isLast = false, repoSelected, onToggleRepoSelection, singleRepo, isSubmodule, submodulePath, isWorktree, mainWorktreePath, onMultiSelect, multiSelectedFiles, headerOnly = false }: RepoSubGroupProps) {
  const repoId = repoStatus.repoId;
  const changeSortMode = useCommitStore(s => s.viewAndSort.changeSortMode);
  const collapseKey = `vscode-repo-${staged ? 'staged' : 'unstaged'}:${repoId}`;
  const dirPrefix = `vscode-${staged ? 'staged' : 'unstaged'}-${repoId}`;
  const dirKeys = collectDirKeys(files, dirPrefix);
  const expanded = viewMode === 'tree' && hasExpandedDirs(dirKeys);
  const isEmpty = files.length === 0;
  // Empty repos default to collapsed; key presence means "explicitly opened"
  const collapsed = isEmpty ? !isCollapsed(collapseKey) : isCollapsed(collapseKey);

  const onStage   = (file: FileStatus) => onStageFiles([file.path]);
  const onUnstage = (file: FileStatus) => onUnstageFiles([file.path]);
  const onStageFolder   = (fs: FileStatus[]) => onStageFiles(fs.map(f => f.path));
  const onUnstageFolder = (fs: FileStatus[]) => onUnstageFiles(fs.map(f => f.path));

  const dirCollapseKey = (dirPath: string) => `${dirPrefix}:${dirPath}`;

  const isFileSelected = (file: FileStatus) =>
    (selectedFile?.repoId === file.repoId && selectedFile.path === file.path) ||
    (multiSelectedFiles?.some(f => f.repoId === file.repoId && f.path === file.path) ?? false);

  const isFileContextActive = (file: FileStatus) =>
    ctxFile?.repoId === file.repoId && ctxFile.path === file.path;

  const handleOpenFile = (file: FileStatus, e: React.MouseEvent) => {
    if (file.status === 'submodule') return;
    if ((e.metaKey || e.ctrlKey) && onMultiSelect) {
      e.stopPropagation();
      onMultiSelect(file);
      return;
    }
    onSelectFile(file);
  };

  return (
    <div>
      {!singleRepo && (
        <RepoHeaderRow
          repoName={repoName}
          repoColor={repoColor}
          isSubmodule={isSubmodule}
          submodulePath={submodulePath}
          isWorktree={isWorktree}
          mainWorktreePath={mainWorktreePath}
          collapsed={collapsed}
          chevronMode={headerOnly ? 'spacer' : 'toggle'}
          onToggle={headerOnly ? undefined : () => toggleCollapsed(collapseKey)}
          onContextMenu={onRepoContextMenu}
          checkbox={staged && onToggleRepoSelection ? {
            checked: isEmpty ? false : (repoSelected ?? true),
            disabled: isEmpty,
            marginLeft: 8,
            title: l10n.t('Include this repository in the commit'),
            onToggle: onToggleRepoSelection,
          } : undefined}
          rightOutsideMain
          right={!isEmpty ? hovered => (
            <>
              {viewMode === 'tree' && !collapsed && dirKeys.length > 0 && (
                <InlineIconBtn
                  icon={expanded ? 'collapse-all' : 'expand-all'}
                  title={expanded ? l10n.t('Collapse') : l10n.t('Expand')}
                  visible={hovered}
                  onClick={e => { e.stopPropagation(); setDirsCollapsed(dirKeys, expanded); }}
                />
              )}
              <InlineIconBtn icon="diff-multiple" title={staged ? l10n.t('Open Staged Changes') : l10n.t('Open Changes')} visible={hovered} onClick={e => { e.stopPropagation(); onOpenChanges(); }} />
              {!staged && (
                <InlineIconBtn icon="discard" title={l10n.t('Rollback All')} visible={hovered} onClick={e => { e.stopPropagation(); onRollback(files); }} />
              )}
              {staged ? (
                <InlineIconBtn icon="remove" title={l10n.t('Unstage All')} visible={hovered} onClick={e => { e.stopPropagation(); onUnstageFiles(files.map(f => f.path)); }} />
              ) : (
                <InlineIconBtn icon="add" title={l10n.t('Stage All')} visible={hovered} onClick={e => { e.stopPropagation(); onStageFiles(files.map(f => f.path)); }} />
              )}
              <CountBadge variant="vscodeRepo">{files.length}</CountBadge>
            </>
          ) : undefined}
        />
      )}
      {!headerOnly && !collapsed && (
        <div style={!isLast ? { borderBottom: '1px solid var(--vscode-panel-border)' } : undefined}>
          {isEmpty ? (
            <EmptyChangesNotice text={l10n.t('No changes')} />
          ) : (
            <GenericFileTree<FileStatus>
              files={viewMode === 'flat' ? sortChanges(files, changeSortMode) : files}
              viewMode={viewMode}
              flatNoSpacer
              iconTheme={iconTheme}
              statusColor={statusColor}
              statusLetter={statusLetter}
              isDirOpen={dirPath => !isCollapsed(dirCollapseKey(dirPath))}
              toggleDir={dirPath => toggleCollapsed(dirCollapseKey(dirPath))}
              isFileSelected={isFileSelected}
              isFileContextActive={isFileContextActive}
              onOpenFile={handleOpenFile}
              onContextMenuFile={(e, file) => onContextMenu(e, file)}
              onContextMenuDir={(e, dirPath, files) => onFolderContextMenu(e, repoId, dirPath, files)}
              isDirContextActive={dirPath => activeFolderPath === dirPath}
              renderFileActions={(file, hovered) => file.status === 'submodule' ? null : (
                <>
                  {file.status === 'conflicted' && (
                    <InlineIconBtn icon="git-merge" title={l10n.t('Resolve Conflicts')} visible={hovered} onClick={e => { e.stopPropagation(); onResolveMerge(file); }} />
                  )}
                  <InlineIconBtn icon="go-to-file" title={l10n.t('Open file')} visible={hovered} onClick={e => { e.stopPropagation(); onOpenFile(file); }} />
                  {!staged && (
                    <InlineIconBtn icon="discard" title={l10n.t('Rollback')} visible={hovered} onClick={e => { e.stopPropagation(); onRollback([file]); }} />
                  )}
                  {staged ? (
                    <InlineIconBtn icon="remove" title={l10n.t('Unstage')} visible={hovered} onClick={e => { e.stopPropagation(); onUnstage(file); }} />
                  ) : (
                    <InlineIconBtn icon="add" title={l10n.t('Stage')} visible={hovered} onClick={e => { e.stopPropagation(); onStage(file); }} />
                  )}
                </>
              )}
              renderDirActions={(dirFiles, hovered) => (
                <>
                  {!staged && (
                    <InlineIconBtn icon="discard" title={l10n.t('Rollback folder')} visible={hovered} onClick={e => { e.stopPropagation(); onRollback(dirFiles); }} />
                  )}
                  {staged ? (
                    <InlineIconBtn icon="remove" title={l10n.t('Unstage folder')} visible={hovered} onClick={e => { e.stopPropagation(); onUnstageFolder(dirFiles); }} />
                  ) : (
                    <InlineIconBtn icon="add" title={l10n.t('Stage folder')} visible={hovered} onClick={e => { e.stopPropagation(); onStageFolder(dirFiles); }} />
                  )}
                </>
              )}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ── Section header ────────────────────────────────────────────────────────

interface SectionHeaderProps {
  title: string;
  /** Omitted for a section with nothing to count (e.g. "Unchanged"). */
  count?: number;
  collapsed: boolean;
  onToggle: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  actionIcon?: string;
  actionTitle?: string;
  onAction?: () => void;
  secondActionIcon?: string;
  secondActionTitle?: string;
  onSecondAction?: () => void;
  openChangesIcon?: string;
  openChangesTitle?: string;
  onOpenChanges?: () => void;
  /** Adds a top border — used when the section above is expanded, whose own bottom border is suppressed since it isn't followed by another repo group of its own kind. */
  topBorder?: boolean;
}

function SectionHeader({ title, count, collapsed, onToggle, onContextMenu, actionIcon, actionTitle, onAction, secondActionIcon, secondActionTitle, onSecondAction, openChangesIcon, openChangesTitle, onOpenChanges, topBorder }: SectionHeaderProps) {
  return (
    <SectionHeaderBar
      title={title}
      collapsed={collapsed}
      onToggle={onToggle}
      onContextMenu={onContextMenu}
      topBorder={topBorder}
      right={hovered => (
        <>
          {onOpenChanges && openChangesIcon && (
            <InlineIconBtn icon={openChangesIcon} title={openChangesTitle ?? ''} visible={hovered} onClick={e => { e.stopPropagation(); onOpenChanges(); }} />
          )}
          {onSecondAction && secondActionIcon && (
            <InlineIconBtn icon={secondActionIcon} title={secondActionTitle ?? ''} visible={hovered} onClick={e => { e.stopPropagation(); onSecondAction(); }} />
          )}
          {onAction && actionIcon && (
            <InlineIconBtn icon={actionIcon} title={actionTitle ?? ''} visible={hovered} onClick={e => { e.stopPropagation(); onAction(); }} />
          )}
          {count !== undefined && <CountBadge variant="pill">{count}</CountBadge>}
        </>
      )}
    />
  );
}

// ── Main VscodeView ───────────────────────────────────────────────────────

export function VscodeView({
  workspaceSingleRepo = false,
  repos, repoMetas, selectedFile, ctxFile, viewMode,
  isCollapsed, toggleCollapsed, hasExpandedDirs, setDirsCollapsed,
  onSelectFile, onContextMenu, onFolderContextMenu, onOpenFile, onRollback, onResolveMerge,
  onStageFiles, onUnstageFiles, onStageAll, onUnstageAll,
  onRepoContextMenu, onOpenStagedChanges, onOpenUnstagedChanges, iconTheme, activeFolderPath,
  selectedRepos, onToggleRepoSelection, onOpenAllChanges,
  onMultiSelect, multiSelectedFiles, amendGroups = [],
}: Props) {
  const metaMap = new Map(repoMetas.map(m => [m.id, m]));
  const STAGED_COLLAPSE_KEY = 'vscode-section:staged';
  const UNSTAGED_COLLAPSE_KEY = 'vscode-section:unstaged';
  const stagedCollapsed   = isCollapsed(STAGED_COLLAPSE_KEY);
  const unstagedCollapsed = isCollapsed(UNSTAGED_COLLAPSE_KEY);

  const conflictGroups: ConflictGroup[] = [];
  const normalUnstagedByRepo = new Map<string, FileStatus[]>();
  const excludedGroups: ExcludedGroup[] = [];
  for (const r of repos) {
    const meta = metaMap.get(r.repoId);
    const repoName = meta?.name ?? r.repoId.split('/').pop() ?? r.repoId;
    const repoColor = meta?.color ?? '#4ec9b0';
    const conflicts: FileStatus[] = [];
    const normal: FileStatus[] = [];
    const excluded: FileStatus[] = [];
    for (const f of r.unstagedFiles) {
      if (f.status === 'conflicted') conflicts.push(f);
      else if (f.searchExcluded) excluded.push(f);
      else normal.push(f);
    }
    if (conflicts.length > 0) {
      conflictGroups.push({ repoId: r.repoId, repoName, repoColor, files: conflicts });
    }
    normalUnstagedByRepo.set(r.repoId, normal);
    if (excluded.length > 0) {
      excludedGroups.push({ repoId: r.repoId, repoName, repoColor, files: excluded });
    }
  }
  const hasConflicts = conflictGroups.length > 0;
  const conflictRepoIds = new Set(conflictGroups.map(g => g.repoId));
  const hasExcluded = excludedGroups.length > 0;
  const excludedRepoIds = new Set(excludedGroups.map(g => g.repoId));

  const totalStaged   = repos.reduce((s, r) => s + r.stagedFiles.length, 0);
  const totalUnstaged = repos.reduce((s, r) => s + (normalUnstagedByRepo.get(r.repoId)?.length ?? 0), 0);

  const stagedRepos = repos.filter(r => r.stagedFiles.length > 0);

  // Mirrors VscodeRepoGroup's own `collapsed` calculation. The last staged repo group
  // suppresses its own bottom border (being the last group in its section), so "Changes"
  // below only needs its own top border to cover that gap when that last group is actually
  // expanded — when it's collapsed, its header's border already closes the section off.
  const lastStagedRepo = stagedRepos[stagedRepos.length - 1];
  const lastStagedRepoExpanded = lastStagedRepo
    ? (lastStagedRepo.stagedFiles.length === 0
        ? isCollapsed(`vscode-repo-staged:${lastStagedRepo.repoId}`)
        : !isCollapsed(`vscode-repo-staged:${lastStagedRepo.repoId}`))
    : false;

  const isSingleRepo = workspaceSingleRepo && repos.length === 1;
  const singleRepoStatus = isSingleRepo ? repos[0] : null;
  const singleMeta = singleRepoStatus ? metaMap.get(singleRepoStatus.repoId) : null;

  // With several repos, those without changes go to their own "Unchanged" section at the
  // bottom instead of each showing an empty group in "Changes".
  const amendRepoIds = new Set(amendGroups.filter(g => g.files.length > 0).map(g => g.repoId));
  const isUnchanged = (r: RepoStatus) => r.stagedFiles.length === 0 && r.unstagedFiles.length === 0 && !amendRepoIds.has(r.repoId);
  const unchangedRepos = isSingleRepo ? [] : repos.filter(isUnchanged);
  const unstagedRepos = repos.filter(r => {
    const normalCount = normalUnstagedByRepo.get(r.repoId)?.length ?? 0;
    if (r.stagedFiles.length === 0 && normalCount === 0 && (amendRepoIds.has(r.repoId) || excludedRepoIds.has(r.repoId) || conflictRepoIds.has(r.repoId))) return false;
    return (r.stagedFiles.length === 0 || normalCount > 0) && !(unchangedRepos.length > 0 && isUnchanged(r));
  });
  const unchanged = unchangedSectionState('vscode-section:unchanged', unchangedRepos.length, isCollapsed);
  // As for "Changes" under the staged groups: a top border only when the group above is open.
  const lastUnstagedRepo = unstagedRepos[unstagedRepos.length - 1];
  const lastUnstagedRepoExpanded = lastUnstagedRepo
    ? ((normalUnstagedByRepo.get(lastUnstagedRepo.repoId)?.length ?? 0) === 0
        ? isCollapsed(`vscode-repo-unstaged:${lastUnstagedRepo.repoId}`)
        : !isCollapsed(`vscode-repo-unstaged:${lastUnstagedRepo.repoId}`))
    : false;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      {/* ── Single-repo top header ── */}
      {singleRepoStatus && (
        <SingleRepoHeader
          repoStatus={singleRepoStatus}
          repoName={singleMeta?.name ?? singleRepoStatus.repoId.split('/').pop() ?? singleRepoStatus.repoId}
          repoColor={singleMeta?.color ?? '#4ec9b0'}
          isSubmodule={singleMeta?.isSubmodule}
          submodulePath={singleMeta?.submodulePath}
          isWorktree={singleMeta?.isWorktree}
          mainWorktreePath={singleMeta?.mainWorktreePath}
          onRepoContextMenu={(e, rid) => onRepoContextMenu(e, rid, true)}
          onOpenAllChanges={onOpenAllChanges ?? (() => {})}
          hideOpenChanges
        />
      )}

      {/* ── Merge Conflicts ── */}
      <ConflictsPartition
        groups={conflictGroups}
        showRepoName={!isSingleRepo}
        layout="vscode"
        viewMode={viewMode}
        selectedFile={selectedFile}
        ctxFile={ctxFile}
        iconTheme={iconTheme}
        isFileSelected={() => false}
        isCollapsed={isCollapsed}
        toggleCollapsed={toggleCollapsed}
        onToggleFile={() => {}}
        onSetFiles={() => {}}
        onSelectFile={onSelectFile}
        onContextMenu={(e, file) => onContextMenu(e, file, false)}
        onFolderContextMenu={(e, rid, fp, fs) => onFolderContextMenu(e, rid, fp, fs, false)}
        onOpenFile={onOpenFile}
        onRollback={onRollback}
        onResolveMerge={onResolveMerge}
        onStageFiles={onStageFiles}
        activeFolderPath={activeFolderPath}
        onMultiSelect={onMultiSelect}
        multiSelectedFiles={multiSelectedFiles}
      />

      {/* ── Staged Changes ── */}
      <SectionHeader
        title={l10n.t('Staged Changes')}
        count={totalStaged}
        collapsed={stagedCollapsed}
        onToggle={() => toggleCollapsed(STAGED_COLLAPSE_KEY)}
        onContextMenu={_e => {/* no-op for now */}}
        topBorder={hasConflicts && !isCollapsed(CONFLICTS_SECTION_COLLAPSE_KEY)}
        actionIcon={totalStaged > 0 ? "remove" : undefined}
        actionTitle={totalStaged > 0 ? l10n.t('Unstage All') : undefined}
        onAction={totalStaged > 0 ? () => repos.forEach(r => onUnstageAll(r.repoId)) : undefined}
        openChangesIcon={isSingleRepo ? 'diff-multiple' : undefined}
        openChangesTitle={isSingleRepo ? l10n.t('Open Staged Changes') : undefined}
        onOpenChanges={isSingleRepo && singleRepoStatus ? () => onOpenStagedChanges(singleRepoStatus.repoId) : undefined}
      />
      {!stagedCollapsed && (() => {
        return stagedRepos.map((r, idx) => {
          const meta = metaMap.get(r.repoId);
          return (
            <VscodeRepoGroup
              key={r.repoId}
              isFirst={idx === 0}
              isLast={idx === stagedRepos.length - 1}
              repoStatus={r}
              repoName={meta?.name ?? r.repoId.split('/').pop() ?? r.repoId}
              repoColor={meta?.color ?? '#4ec9b0'}
              staged={true}
              files={r.stagedFiles}
              viewMode={viewMode}
              selectedFile={selectedFile}
              ctxFile={ctxFile}
              iconTheme={iconTheme}
              isCollapsed={isCollapsed}
              toggleCollapsed={toggleCollapsed}
              hasExpandedDirs={hasExpandedDirs}
              setDirsCollapsed={setDirsCollapsed}
              activeFolderPath={activeFolderPath}
              onSelectFile={onSelectFile}
              onContextMenu={(e, file) => onContextMenu(e, file, true)}
              onFolderContextMenu={(e, rid, fp, fs) => onFolderContextMenu(e, rid, fp, fs, true)}
              onOpenFile={onOpenFile}
              onRollback={onRollback}
              onResolveMerge={onResolveMerge}
              onStageFiles={paths => onStageFiles(r.repoId, paths)}
              onUnstageFiles={paths => onUnstageFiles(r.repoId, paths)}
              onRepoContextMenu={e => onRepoContextMenu(e, r.repoId, true)}
              onOpenChanges={() => onOpenStagedChanges(r.repoId)}
              repoSelected={selectedRepos.has(r.repoId)}
              onToggleRepoSelection={() => onToggleRepoSelection(r.repoId)}
              singleRepo={isSingleRepo}
              isSubmodule={meta?.isSubmodule}
              submodulePath={meta?.submodulePath}
              isWorktree={meta?.isWorktree}
              mainWorktreePath={meta?.mainWorktreePath}
              onMultiSelect={onMultiSelect}
              multiSelectedFiles={multiSelectedFiles}
            />
          );
        });
      })()}

      {/* ── Changes ── */}
      <FileGroupContextSlot files={repos.flatMap(r => normalUnstagedByRepo.get(r.repoId) ?? [])} allowStage>
        {({ onContextMenu: onChangesCtx }) => (
          <SectionHeader
            title={l10n.t('Changes')}
            count={totalUnstaged}
            collapsed={unstagedCollapsed}
            onToggle={() => toggleCollapsed(UNSTAGED_COLLAPSE_KEY)}
            onContextMenu={onChangesCtx}
            actionIcon={totalUnstaged > 0 ? "add" : undefined}
            actionTitle={totalUnstaged > 0 ? l10n.t('Stage All') : undefined}
            onAction={totalUnstaged > 0 ? () => {
              if (hasExcluded) {
                repos.forEach(r => {
                  const paths = (normalUnstagedByRepo.get(r.repoId) ?? []).map(f => f.path);
                  if (paths.length > 0) onStageFiles(r.repoId, paths);
                });
              } else {
                repos.forEach(r => onStageAll(r.repoId));
              }
            } : undefined}
            secondActionIcon={totalUnstaged > 0 ? "discard" : undefined}
            secondActionTitle={totalUnstaged > 0 ? l10n.t('Rollback All') : undefined}
            onSecondAction={totalUnstaged > 0 ? () => onRollback(repos.flatMap(r => normalUnstagedByRepo.get(r.repoId) ?? [])) : undefined}
            openChangesIcon={isSingleRepo ? 'diff-multiple' : undefined}
            openChangesTitle={isSingleRepo ? l10n.t('Open Changes') : undefined}
            onOpenChanges={isSingleRepo && singleRepoStatus ? () => onOpenUnstagedChanges(singleRepoStatus.repoId) : undefined}
            topBorder={!stagedCollapsed && totalStaged > 0 && lastStagedRepoExpanded}
          />
        )}
      </FileGroupContextSlot>
      {!unstagedCollapsed && (() => {
        return unstagedRepos.map((r, idx) => {
          const meta = metaMap.get(r.repoId);
          return (
            <VscodeRepoGroup
              key={r.repoId}
              isFirst={idx === 0}
              isLast={idx === unstagedRepos.length - 1}
              repoStatus={r}
              repoName={meta?.name ?? r.repoId.split('/').pop() ?? r.repoId}
              repoColor={meta?.color ?? '#4ec9b0'}
              staged={false}
              files={normalUnstagedByRepo.get(r.repoId) ?? []}
              viewMode={viewMode}
              selectedFile={selectedFile}
              ctxFile={ctxFile}
              iconTheme={iconTheme}
              isCollapsed={isCollapsed}
              toggleCollapsed={toggleCollapsed}
              hasExpandedDirs={hasExpandedDirs}
              setDirsCollapsed={setDirsCollapsed}
              activeFolderPath={activeFolderPath}
              onSelectFile={onSelectFile}
              onContextMenu={(e, file) => onContextMenu(e, file, false)}
              onFolderContextMenu={(e, rid, fp, fs) => onFolderContextMenu(e, rid, fp, fs, false)}
              onOpenFile={onOpenFile}
              onRollback={onRollback}
              onResolveMerge={onResolveMerge}
              onStageFiles={paths => onStageFiles(r.repoId, paths)}
              onUnstageFiles={paths => onUnstageFiles(r.repoId, paths)}
              onRepoContextMenu={e => onRepoContextMenu(e, r.repoId, false)}
              onOpenChanges={() => onOpenUnstagedChanges(r.repoId)}
              singleRepo={isSingleRepo}
              isSubmodule={meta?.isSubmodule}
              submodulePath={meta?.submodulePath}
              isWorktree={meta?.isWorktree}
              mainWorktreePath={meta?.mainWorktreePath}
              onMultiSelect={onMultiSelect}
              multiSelectedFiles={multiSelectedFiles}
            />
          );
        });
      })()}

      <ExcludedPartition
        groups={excludedGroups}
        showRepoName={!isSingleRepo}
        layout="vscode"
        topBorder={!unstagedCollapsed && totalUnstaged > 0 && lastUnstagedRepoExpanded}
        viewMode={viewMode}
        selectedFile={selectedFile}
        ctxFile={ctxFile}
        iconTheme={iconTheme}
        isFileSelected={() => false}
        isCollapsed={isCollapsed}
        toggleCollapsed={toggleCollapsed}
        onToggleFile={() => {}}
        onSetFiles={() => {}}
        onSelectFile={onSelectFile}
        onContextMenu={(e, file) => onContextMenu(e, file, false)}
        onFolderContextMenu={(e, rid, fp, fs) => onFolderContextMenu(e, rid, fp, fs, false)}
        onOpenFile={onOpenFile}
        onRollback={onRollback}
        onResolveMerge={onResolveMerge}
        onStageFiles={onStageFiles}
        activeFolderPath={activeFolderPath}
        onMultiSelect={onMultiSelect}
        multiSelectedFiles={multiSelectedFiles}
      />

      <AmendPartition
        groups={amendGroups}
        showRepoName={!isSingleRepo}
        layout="vscode"
        topBorder={hasExcluded ? !isCollapsed(EXCLUDED_SECTION_COLLAPSE_KEY) : (!unstagedCollapsed && totalUnstaged > 0 && lastUnstagedRepoExpanded)}
        viewMode={viewMode}
        selectedFile={selectedFile}
        ctxFile={ctxFile}
        iconTheme={iconTheme}
        isFileSelected={() => false}
        isCollapsed={isCollapsed}
        toggleCollapsed={toggleCollapsed}
        onToggleFile={() => {}}
        onSetFiles={() => {}}
        onSelectFile={onSelectFile}
        onContextMenu={(e, file) => onContextMenu(e, file, false)}
        onFolderContextMenu={(e, rid, fp, fs) => onFolderContextMenu(e, rid, fp, fs, false)}
        onOpenFile={onOpenFile}
        onRollback={onRollback}
        onResolveMerge={onResolveMerge}
        activeFolderPath={activeFolderPath}
        onMultiSelect={onMultiSelect}
        multiSelectedFiles={multiSelectedFiles}
      />

      {/* ── Unchanged ── */}
      {unchangedRepos.length > 0 && (
        <SectionHeader
          title={l10n.t({ message: 'Unchanged', comment: ['Commit panel section: repositories with no changes'] })}
          collapsed={unchanged.collapsed}
          onToggle={() => toggleCollapsed(unchanged.key)}
          onContextMenu={_e => {/* no-op */}}
          topBorder={amendRepoIds.size > 0 || hasExcluded || (!unstagedCollapsed && lastUnstagedRepoExpanded)}
        />
      )}
      {unchangedRepos.length > 0 && !unchanged.collapsed && unchangedRepos.map((r, idx) => {
        const meta = metaMap.get(r.repoId);
        return (
          <VscodeRepoGroup
            key={r.repoId}
            headerOnly
            isFirst={idx === 0}
            isLast={idx === unchangedRepos.length - 1}
            repoStatus={r}
            repoName={meta?.name ?? r.repoId.split('/').pop() ?? r.repoId}
            repoColor={meta?.color ?? '#4ec9b0'}
            staged={false}
            files={[]}
            viewMode={viewMode}
            selectedFile={selectedFile}
            ctxFile={ctxFile}
            iconTheme={iconTheme}
            isCollapsed={isCollapsed}
            toggleCollapsed={toggleCollapsed}
            hasExpandedDirs={hasExpandedDirs}
            setDirsCollapsed={setDirsCollapsed}
            activeFolderPath={activeFolderPath}
            onSelectFile={onSelectFile}
            onContextMenu={(e, file) => onContextMenu(e, file, false)}
            onFolderContextMenu={(e, rid, fp, fs) => onFolderContextMenu(e, rid, fp, fs, false)}
            onOpenFile={onOpenFile}
            onRollback={onRollback}
            onResolveMerge={onResolveMerge}
            onStageFiles={paths => onStageFiles(r.repoId, paths)}
            onUnstageFiles={paths => onUnstageFiles(r.repoId, paths)}
            onRepoContextMenu={e => onRepoContextMenu(e, r.repoId, false)}
            onOpenChanges={() => onOpenUnstagedChanges(r.repoId)}
            singleRepo={false}
            isSubmodule={meta?.isSubmodule}
            submodulePath={meta?.submodulePath}
            isWorktree={meta?.isWorktree}
            mainWorktreePath={meta?.mainWorktreePath}
          />
        );
      })}

      <div style={{ flex: 1, minHeight: '40px' }} />
    </div>
  );
}
