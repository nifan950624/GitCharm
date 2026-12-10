import React from 'react';
import type { ChangelistData, FileStatus, RepoStatus } from '../../shared/types';
import type { ViewMode } from '../store/commitStore';
import type { IconThemeData } from '../../../host/types/messages';
import { FileTree } from './FileTree';
import { OpenChangesBtn } from '../../shared/OpenChangesBtn';
import { InlineIconBtn } from '../../shared/InlineIconBtn';
import * as l10n from '@vscode/l10n';
import { unchangedSectionState } from './unchangedSection';
import { CountBadge, EmptyChangesNotice, RepoHeaderRow, SectionHeaderBar } from './CommitHeaderPrimitives';
import { FileGroupQuickActions } from './FileGroupActionSlot';
import { collectDirKeys } from './fileStatusMeta';

export interface RepoFileGroup {
  repoId: string;
  repoName: string;
  repoColor: string;
  repoStatus?: RepoStatus;
  files: FileStatus[];
  isSubmodule?: boolean;
  submodulePath?: string;
  isWorktree?: boolean;
  mainWorktreePath?: string;
}

interface Props {
  changelist: ChangelistData;
  repoGroups: RepoFileGroup[];
  isFixed: boolean;
  multiRepo: boolean;
  singleRepo?: boolean;
  /** Suppresses the group's bottom border when it's the last visible changelist group — avoids a dangling border with nothing below to visually merge into. */
  isLast?: boolean;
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
  onHeaderContextMenu: (e: React.MouseEvent, changelistId: string) => void;
  onRepoContextMenu: (e: React.MouseEvent, repoId: string, changelistId?: string) => void;
  onOpenChanges: (repoId: string) => void;
  iconTheme?: IconThemeData | null;
  activeFolderPath?: string | null;
  ctxFile?: { repoId: string; path: string } | null;
  onMultiSelect?: (file: FileStatus) => void;
  multiSelectedFiles?: FileStatus[];
}

export function ChangelistGroup({
  changelist, repoGroups, isFixed: _isFixed, multiRepo, singleRepo, isLast = false,
  selectedFile, viewMode,
  isFileSelected, isCollapsed, toggleCollapsed, hasExpandedDirs, setDirsCollapsed,
  onToggleFile, onSetFiles, onSelectFile, onContextMenu, onFolderContextMenu,
  onOpenFile, onRollback, onResolveMerge, onHeaderContextMenu, onRepoContextMenu, onOpenChanges, iconTheme, activeFolderPath, ctxFile,
  onMultiSelect, multiSelectedFiles,
}: Props) {
  const collapseKey = `cl:${changelist.id}`;
  const collapsed = isCollapsed(collapseKey);
  const allFiles = repoGroups.flatMap(g => g.files);
  const totalFiles = allFiles.length;
  const selectedCount = allFiles.filter(f => isFileSelected(f.repoId, f.path)).length;
  const allSelected = totalFiles > 0 && selectedCount === totalFiles;
  const someSelected = selectedCount > 0 && !allSelected;

  const toggleAll = () => {
    for (const g of repoGroups) {
      onSetFiles(g.repoId, g.files.map(f => f.path), !allSelected);
    }
  };

  return (
    <div>
      <SectionHeaderBar
        title={changelist.name}
        collapsed={collapsed}
        onToggle={() => toggleCollapsed(collapseKey)}
        onContextMenu={e => onHeaderContextMenu(e, changelist.id)}
        checkbox={{
          checked: allSelected,
          indeterminate: someSelected,
          disabled: totalFiles === 0,
          title: l10n.t('Select all files in this changelist'),
          onToggle: toggleAll,
        }}
        right={totalFiles > 0 ? hovered => (
          <>
            <FileGroupQuickActions files={allFiles} visible={hovered} />
            <CountBadge variant="pill" active={selectedCount > 0}>
              {selectedCount}/{totalFiles}
            </CountBadge>
          </>
        ) : undefined}
      />

      {!collapsed && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {repoGroups.length === 0 && (
            <EmptyChangesNotice text={l10n.t('No files')} withBorder />
          )}
          {repoGroups.map((group, idx) => (
            <RepoSubGroup
              key={group.repoId}
              isFirst={idx === 0}
              isLast={isLast && idx === repoGroups.length - 1}
              defaultCollapsed={group.files.length === 0}
              repoId={group.repoId}
              repoName={group.repoName}
              repoColor={group.repoColor}
              repoStatus={group.repoStatus}
              files={group.files}
              multiRepo={multiRepo}
              singleRepo={singleRepo}
              isSubmodule={group.isSubmodule}
              submodulePath={group.submodulePath}
              isWorktree={group.isWorktree}
              mainWorktreePath={group.mainWorktreePath}
              selectedFile={selectedFile}
              viewMode={viewMode}
              isFileSelected={isFileSelected}
              isCollapsed={isCollapsed}
              toggleCollapsed={toggleCollapsed}
              hasExpandedDirs={hasExpandedDirs}
              setDirsCollapsed={setDirsCollapsed}
              onToggleFile={onToggleFile}
              onSetFiles={onSetFiles}
              onSelectFile={onSelectFile}
              onContextMenu={onContextMenu}
              onFolderContextMenu={onFolderContextMenu}
              onOpenFile={onOpenFile}
              onRollback={onRollback}
              onResolveMerge={onResolveMerge}
              onRepoContextMenu={onRepoContextMenu}
              onOpenChanges={onOpenChanges}
              iconTheme={iconTheme}
              activeFolderPath={activeFolderPath}
              changelistId={changelist.id}
              ctxFile={ctxFile}
              onMultiSelect={onMultiSelect}
              multiSelectedFiles={multiSelectedFiles}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── "Unchanged" group ─────────────────────────────────────────────────────────

/**
 * The repos with no changes, listed at the bottom under their own changelist-style header
 * instead of each taking an empty "No changes" group in "Changes".
 */
export function UnchangedReposGroup({ repoGroups, isCollapsed, toggleCollapsed, onRepoContextMenu, ...rest }: {
  repoGroups: RepoFileGroup[];
  isCollapsed: (key: string) => boolean;
  toggleCollapsed: (key: string) => void;
  onRepoContextMenu: (e: React.MouseEvent, repoId: string, changelistId?: string) => void;
} & Pick<Props, 'selectedFile' | 'viewMode' | 'isFileSelected' | 'hasExpandedDirs' | 'setDirsCollapsed' | 'onToggleFile' | 'onSetFiles' | 'onSelectFile' | 'onContextMenu' | 'onFolderContextMenu' | 'onOpenFile' | 'onRollback' | 'onResolveMerge' | 'onOpenChanges'>) {
  const { key, collapsed } = unchangedSectionState('cl-section:unchanged', repoGroups.length, isCollapsed);
  return (
    <div>
      <SectionHeaderBar
        title={l10n.t({ message: 'Unchanged', comment: ['Commit panel section: repositories with no changes'] })}
        collapsed={collapsed}
        onToggle={() => toggleCollapsed(key)}
        checkbox={{ checked: false, disabled: true, onToggle: () => {} }}
      />
      {!collapsed && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {repoGroups.map((group, idx) => (
            <RepoSubGroup
              key={group.repoId}
              {...rest}
              headerOnly
              isFirst={idx === 0}
              isLast={idx === repoGroups.length - 1}
              repoId={group.repoId}
              repoName={group.repoName}
              repoColor={group.repoColor}
              repoStatus={group.repoStatus}
              files={[]}
              multiRepo
              isSubmodule={group.isSubmodule}
              submodulePath={group.submodulePath}
              isWorktree={group.isWorktree}
              mainWorktreePath={group.mainWorktreePath}
              isCollapsed={isCollapsed}
              toggleCollapsed={toggleCollapsed}
              onRepoContextMenu={onRepoContextMenu}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Repo sub-group inside a changelist ────────────────────────────────────────

interface RepoSubGroupProps {
  repoId: string;
  repoName: string;
  repoColor: string;
  repoStatus?: RepoStatus;
  files: FileStatus[];
  multiRepo: boolean;
  singleRepo?: boolean;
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
  onRepoContextMenu: (e: React.MouseEvent, repoId: string, changelistId?: string) => void;
  onOpenChanges: (repoId: string) => void;
  iconTheme?: IconThemeData | null;
  activeFolderPath?: string | null;
  changelistId?: string;
  ctxFile?: { repoId: string; path: string } | null;
  isFirst?: boolean;
  /** Suppresses the sub-group's bottom border when it's the last repo sub-group in the last visible changelist — avoids a dangling border with nothing below to visually merge into. */
  isLast?: boolean;
  defaultCollapsed?: boolean;
  /** A repo listed under "Unchanged": just its header, always closed — nothing to expand. */
  headerOnly?: boolean;
  onMultiSelect?: (file: FileStatus) => void;
  multiSelectedFiles?: FileStatus[];
}

function RepoSubGroup({
  repoId, repoName, repoColor, files, multiRepo, singleRepo, isSubmodule, submodulePath, isWorktree, mainWorktreePath,
  selectedFile, viewMode,
  isFileSelected, isCollapsed, toggleCollapsed, hasExpandedDirs, setDirsCollapsed,
  onToggleFile, onSetFiles, onSelectFile, onContextMenu, onFolderContextMenu,
  onOpenFile, onRollback, onResolveMerge, onRepoContextMenu, onOpenChanges, iconTheme, activeFolderPath, changelistId, ctxFile, isFirst: _isFirst = false, isLast = false, defaultCollapsed = false, headerOnly = false,
  onMultiSelect, multiSelectedFiles,
}: RepoSubGroupProps) {
  const collapseKey = `cl-repo:${changelistId ?? ''}:${repoId}`;
  // When defaultCollapsed, the key's presence means "user explicitly opened it"
  const collapsed = defaultCollapsed ? !isCollapsed(collapseKey) : isCollapsed(collapseKey);
  const dirKeys = collectDirKeys(files, repoId);
  const expanded = viewMode === 'tree' && hasExpandedDirs(dirKeys);
  const totalFiles = files.length;
  const selectedCount = files.filter(f => isFileSelected(repoId, f.path)).length;
  const allSelected = totalFiles > 0 && selectedCount === totalFiles;
  const someSelected = selectedCount > 0 && !allSelected;

  return (
    <div>
      {multiRepo && !singleRepo && (
        <RepoHeaderRow
          repoName={repoName}
          repoColor={repoColor}
          isSubmodule={isSubmodule}
          submodulePath={submodulePath}
          isWorktree={isWorktree}
          mainWorktreePath={mainWorktreePath}
          collapsed={collapsed}
          chevronMode={headerOnly ? 'closed' : 'toggle'}
          onToggle={headerOnly ? undefined : () => toggleCollapsed(collapseKey)}
          onContextMenu={e => onRepoContextMenu(e, repoId, changelistId)}
          checkbox={{
            checked: allSelected,
            indeterminate: someSelected,
            disabled: totalFiles === 0,
            marginLeft: 18,
            title: l10n.t('Select all files in {0}', repoName),
            onToggle: () => onSetFiles(repoId, files.map(f => f.path), !allSelected),
          }}
          right={hovered => (
            <>
              {viewMode === 'tree' && totalFiles > 0 && !collapsed && dirKeys.length > 0 && (
                <InlineIconBtn
                  icon={expanded ? 'collapse-all' : 'expand-all'}
                  title={expanded ? l10n.t('Collapse') : l10n.t('Expand')}
                  visible={hovered}
                  onClick={e => { e.stopPropagation(); setDirsCollapsed(dirKeys, expanded); }}
                />
              )}
              <OpenChangesBtn visible={hovered && totalFiles > 0} onClick={e => { e.stopPropagation(); onOpenChanges(repoId); }} />
              <FileGroupQuickActions files={files} visible={hovered} />
              {totalFiles > 0 && (
                <CountBadge variant="subtle" active={selectedCount > 0}>
                  {selectedCount}/{totalFiles}
                </CountBadge>
              )}
            </>
          )}
        />
      )}
      {!headerOnly && (!multiRepo || singleRepo || !collapsed) && (
        <div style={!isLast ? { borderBottom: '1px solid var(--vscode-panel-border)' } : undefined}>
          {files.length === 0 ? (
            <EmptyChangesNotice text={l10n.t('No changes')} />
          ) : (
            <FileTree
              repoId={repoId}
              files={files}
              iconTheme={iconTheme}
              selectedFile={selectedFile}
              onSelect={onSelectFile}
              onToggleFile={onToggleFile}
              onSetFiles={onSetFiles}
              isFileSelected={isFileSelected}
              isCollapsed={isCollapsed}
              toggleCollapsed={toggleCollapsed}
              onContextMenu={onContextMenu}
              onFolderContextMenu={onFolderContextMenu}
              onOpenFile={onOpenFile}
              onRollback={onRollback}
              onResolveMerge={onResolveMerge}
              viewMode={viewMode}
              // Tree view steps 18px past the header's own checkbox (6px, or 18px under a repo header) to show nesting;
              // flat rows step 14px, the same as the Simplified view (repo checkbox at 6px, files at FileTree's default 20px).
              basePad={viewMode === 'flat' ? (multiRepo && !singleRepo ? 32 : 20) : (multiRepo && !singleRepo ? 36 : 24)}
              activeFolderPath={activeFolderPath}
              ctxFile={ctxFile}
              onMultiSelect={onMultiSelect}
              multiSelectedFiles={multiSelectedFiles}
            />
          )}
        </div>
      )}
    </div>
  );
}
