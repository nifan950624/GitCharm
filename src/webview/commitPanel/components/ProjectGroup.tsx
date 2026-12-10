import React from 'react';
import type { FileStatus, RepoStatus } from '../../shared/types';
import type { ViewMode } from '../store/commitStore';
import type { IconThemeData } from '../../../host/types/messages';
import { FileTree } from './FileTree';
import { PartitionHeader, previousCommitStyle } from './AmendPartition';
import { OpenChangesBtn } from '../../shared/OpenChangesBtn';
import { InlineIconBtn } from '../../shared/InlineIconBtn';
import { CountBadge, EmptyChangesNotice, RepoHeaderRow, SingleRepoHeader } from './CommitHeaderPrimitives';
import { FileGroupContextSlot, FileGroupQuickActions } from './FileGroupActionSlot';
import { collectDirKeys } from './fileStatusMeta';
import * as l10n from '@vscode/l10n';

export { SingleRepoHeader };

interface Props {
  repoStatus: RepoStatus;
  repoName: string;
  repoColor: string;
  multiRepo: boolean;
  singleRepo?: boolean;
  isFirst?: boolean;
  /** Suppresses the section's bottom border when it's the last repo section in the list — avoids a dangling border with nothing below to visually merge into. */
  isLast?: boolean;
  isSubmodule?: boolean;
  submodulePath?: string;
  isWorktree?: boolean;
  mainWorktreePath?: string;
  selectedFile: { repoId: string; path: string } | null;
  viewMode: ViewMode;
  isFileSelected: (repoId: string, path: string) => boolean;
  isCollapsed: (key: string) => boolean;
  toggleCollapsed: (key: string) => void;
  hasExpandedDirs: (dirKeys: string[]) => boolean;
  setDirsCollapsed: (dirKeys: string[], collapsed: boolean) => void;
  onToggleFile: (repoId: string, path: string) => void;
  onSetFiles: (repoId: string, paths: string[], selected: boolean) => void;
  onSelectFile: (file: FileStatus) => void;
  onContextMenu: (e: React.MouseEvent, file: FileStatus) => void;
  onFolderContextMenu: (e: React.MouseEvent, repoId: string, folderPath: string, files: FileStatus[]) => void;
  onOpenFile: (file: FileStatus) => void;
  onRollback: (files: FileStatus[]) => void;
  onResolveMerge: (file: FileStatus) => void;
  onRepoContextMenu: (e: React.MouseEvent, repoId: string) => void;
  onOpenAllChanges: (repoId: string) => void;
  iconTheme?: IconThemeData | null;
  activeFolderPath?: string | null;
  ctxFile?: { repoId: string; path: string } | null;
  onMultiSelect?: (file: FileStatus) => void;
  multiSelectedFiles?: FileStatus[];
  /** Files from the commit being amended, shown apart from the working tree. */
  amendFiles?: FileStatus[];
}

export function ProjectGroup({
  repoStatus, repoName, repoColor, multiRepo: _multiRepo, singleRepo = false, isFirst: _isFirst = false, isLast = false,
  isSubmodule, submodulePath, isWorktree, mainWorktreePath,
  selectedFile, viewMode,
  isFileSelected, isCollapsed, toggleCollapsed, hasExpandedDirs, setDirsCollapsed,
  onToggleFile, onSetFiles, onSelectFile, onContextMenu, onFolderContextMenu, onOpenFile, onRollback, onResolveMerge,
  onRepoContextMenu, onOpenAllChanges, iconTheme, activeFolderPath, ctxFile,
  onMultiSelect, multiSelectedFiles, amendFiles = [],
}: Props) {
  const repoId = repoStatus.repoId;
  const collapsed = isCollapsed(repoId);

  const fileMap = new Map<string, FileStatus>();
  for (const f of repoStatus.unstagedFiles) fileMap.set(f.path, f);
  for (const f of repoStatus.stagedFiles) fileMap.set(f.path, f);
  const allFiles = Array.from(fileMap.values());
  const normalFiles = allFiles.filter(f => !f.searchExcluded);
  const excludedFiles = allFiles.filter(f => f.searchExcluded);
  const hasExcluded = excludedFiles.length > 0;

  const dirKeys = [
    ...collectDirKeys(normalFiles, repoId),
    ...collectDirKeys(excludedFiles, `excluded:${repoId}`),
    ...collectDirKeys(amendFiles, `amend:${repoId}`),
  ];
  const expanded = viewMode === 'tree' && hasExpandedDirs(dirKeys);
  const previousKey = `amend-part:${repoId}`;
  const currentKey = `current-part:${repoId}`;
  const excludedKey = `excluded-part:${repoId}`;
  const previousCollapsed = isCollapsed(previousKey);
  const currentCollapsed = isCollapsed(currentKey);
  const excludedCollapsed = isCollapsed(excludedKey);
  const split = amendFiles.length > 0;

  const totalFiles = allFiles.length;
  const selectedCount = allFiles.filter(f => isFileSelected(repoId, f.path)).length;
  const allSelected = totalFiles > 0 && selectedCount === totalFiles;
  const someSelected = selectedCount > 0 && !allSelected;

  const normalSelected = normalFiles.filter(f => isFileSelected(repoId, f.path)).length;
  const normalAllSelected = normalFiles.length > 0 && normalSelected === normalFiles.length;
  const normalSomeSelected = normalSelected > 0 && !normalAllSelected;

  const excludedSelected = excludedFiles.filter(f => isFileSelected(repoId, f.path)).length;
  const excludedAllSelected = excludedFiles.length > 0 && excludedSelected === excludedFiles.length;
  const excludedSomeSelected = excludedSelected > 0 && !excludedAllSelected;

  const toggleAll = () => {
    onSetFiles(repoId, allFiles.map(f => f.path), !allSelected);
  };
  const toggleAllNormal = () => {
    onSetFiles(repoId, normalFiles.map(f => f.path), !normalAllSelected);
  };
  const toggleAllExcluded = () => {
    onSetFiles(repoId, excludedFiles.map(f => f.path), !excludedAllSelected);
  };

  const sharedTreeProps = {
    repoId,
    iconTheme,
    selectedFile,
    onSelect: onSelectFile,
    onToggleFile,
    onSetFiles,
    isFileSelected,
    isCollapsed,
    toggleCollapsed,
    onContextMenu,
    onFolderContextMenu,
    onOpenFile,
    onRollback,
    onResolveMerge,
    viewMode,
    activeFolderPath,
    ctxFile,
    onMultiSelect,
    multiSelectedFiles,
  };

  return (
    <div>
      <RepoHeaderRow
        repoName={repoName}
        repoColor={repoColor}
        singleRepo={singleRepo}
        isSubmodule={isSubmodule}
        submodulePath={submodulePath}
        isWorktree={isWorktree}
        mainWorktreePath={mainWorktreePath}
        collapsed={collapsed}
        onToggle={() => toggleCollapsed(repoId)}
        onContextMenu={e => onRepoContextMenu(e, repoId)}
        checkbox={{
          checked: allSelected,
          indeterminate: someSelected,
          disabled: totalFiles === 0,
          marginLeft: 6,
          title: l10n.t('Select all files in this repo'),
          onToggle: toggleAll,
        }}
        right={totalFiles > 0 ? hovered => (
          <>
            {viewMode === 'tree' && !collapsed && dirKeys.length > 0 && (
              <InlineIconBtn
                icon={expanded ? 'collapse-all' : 'expand-all'}
                title={expanded ? l10n.t('Collapse') : l10n.t('Expand')}
                visible={hovered}
                onClick={e => { e.stopPropagation(); setDirsCollapsed(dirKeys, expanded); }}
              />
            )}
            <OpenChangesBtn visible={hovered} onClick={e => { e.stopPropagation(); onOpenAllChanges(repoId); }} />
            <FileGroupQuickActions files={allFiles} visible={hovered} />
            <CountBadge variant="pill" active={selectedCount > 0}>
              {selectedCount}/{totalFiles}
            </CountBadge>
          </>
        ) : undefined}
      />

      {!collapsed && (
        <div style={{ display: 'flex', flexDirection: 'column', ...(!isLast ? { borderBottom: '1px solid var(--vscode-panel-border)' } : {}) }}>
          {normalFiles.length > 0 ? (
            <>
              {(split || hasExcluded) && (
                <FileGroupContextSlot files={normalFiles}>
                  {({ onContextMenu: onPartCtx, renderActions }) => (
                    <PartitionHeader
                      title={l10n.t('Current changes')}
                      count={normalFiles.length}
                      countLabel={hasExcluded ? `${normalSelected}/${normalFiles.length}` : normalFiles.length}
                      collapsed={currentCollapsed}
                      onToggle={() => toggleCollapsed(currentKey)}
                      onContextMenu={onPartCtx}
                      padLeft={20}
                      checkbox={hasExcluded ? {
                        checked: normalAllSelected,
                        indeterminate: normalSomeSelected,
                        title: l10n.t('Select all current changes'),
                        onToggle: toggleAllNormal,
                      } : undefined}
                      actions={renderActions}
                    />
                  )}
                </FileGroupContextSlot>
              )}
              {(!(split || hasExcluded) || !currentCollapsed) && (
                <FileTree {...sharedTreeProps} files={normalFiles} basePad={(split || hasExcluded) ? 36 : undefined} />
              )}
            </>
          ) : !split && !hasExcluded ? (
            <EmptyChangesNotice text={l10n.t('No changes')} />
          ) : null}
          {hasExcluded && (
            <div>
              <FileGroupContextSlot files={excludedFiles}>
                {({ onContextMenu: onPartCtx, renderActions }) => (
                  <PartitionHeader
                    title={l10n.t('Secondary changes')}
                    count={excludedFiles.length}
                    countLabel={`${excludedSelected}/${excludedFiles.length}`}
                    collapsed={excludedCollapsed}
                    onToggle={() => toggleCollapsed(excludedKey)}
                    onContextMenu={onPartCtx}
                    hint={l10n.t('Changed files matching VS Code files.exclude or search.exclude. Kept apart and unchecked by default so they stay out of primary changes.')}
                    padLeft={20}
                    topBorder={normalFiles.length > 0}
                    checkbox={{
                      checked: excludedAllSelected,
                      indeterminate: excludedSomeSelected,
                      title: l10n.t('Select all secondary changes'),
                      onToggle: toggleAllExcluded,
                    }}
                    actions={renderActions}
                  />
                )}
              </FileGroupContextSlot>
              {!excludedCollapsed && (
                <FileTree {...sharedTreeProps} files={excludedFiles} basePad={36} collapseScope="excluded:" />
              )}
            </div>
          )}
          {split && (
            <div style={previousCommitStyle}>
              <PartitionHeader
                title={l10n.t('Previous commit')}
                count={amendFiles.length}
                collapsed={previousCollapsed}
                onToggle={() => toggleCollapsed(previousKey)}
                hint={l10n.t('Files already in the commit you are amending. They stay in it, and are not part of the selection above.')}
                padLeft={20}
                topBorder={normalFiles.length > 0 || hasExcluded}
              />
              {!previousCollapsed && (
                <FileTree {...sharedTreeProps} files={amendFiles} basePad={36} hideSelection collapseScope="amend:" />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
