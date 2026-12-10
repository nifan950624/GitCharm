import React, { useState } from 'react';
import type { FileStatus } from '../../shared/types';
import { useCommitStore, type ViewMode } from '../store/commitStore';
import { sortChanges } from '../changeSort';
import type { IconThemeData } from '../../../host/types/messages';
import { Codicon } from '../../shared/Codicon';
import { GenericFileTree } from '../../shared/GenericFileTree';
import { FileTree } from './FileTree';
import { CountBadge, HeaderCheckbox, SectionHeaderBar, type HeaderCheckboxProps } from './CommitHeaderPrimitives';
import { FileGroupContextSlot } from './FileGroupActionSlot';
import { statusColor, statusLetter } from './fileStatusMeta';

export interface PartitionGroup {
  repoId: string;
  repoName: string;
  repoColor?: string;
  files: FileStatus[];
}

export interface PartitionTreeProps {
  viewMode: ViewMode;
  selectedFile: { repoId: string; path: string } | null;
  ctxFile?: { repoId: string; path: string } | null;
  iconTheme?: IconThemeData | null;
  isFileSelected: (repoId: string, path: string) => boolean;
  isCollapsed: (key: string) => boolean;
  toggleCollapsed: (key: string) => void;
  onToggleFile: (repoId: string, path: string) => void;
  onSetFiles: (repoId: string, paths: string[], selected: boolean) => void;
  onSelectFile: (file: FileStatus) => void;
  onContextMenu: (e: React.MouseEvent, file: FileStatus) => void;
  onFolderContextMenu: (e: React.MouseEvent, repoId: string, folderPath: string, files: FileStatus[]) => void;
  onOpenFile: (file: FileStatus) => void;
  onRollback: (files: FileStatus[]) => void;
  onResolveMerge: (file: FileStatus) => void;
  onStageFile?: (file: FileStatus) => void;
  activeFolderPath?: string | null;
  onMultiSelect?: (file: FileStatus) => void;
  multiSelectedFiles?: FileStatus[];
}

export interface PartitionHeaderProps {
  title: string;
  count: number;
  /** Overrides the plain `count` display (e.g. `${selected}/${total}` when selectable). */
  countLabel?: React.ReactNode;
  collapsed: boolean;
  onToggle: () => void;
  hint?: string;
  /** Left padding in px so the chevron (or checkbox) lines up with headers above it. */
  padLeft?: number;
  topBorder?: boolean;
  /** Optional accent color for title and subtle highlight (e.g. Merge Conflicts). */
  accentColor?: string;
  /** Optional bulk-selection checkbox (used by selectable partitions in Simplified mode). */
  checkbox?: Omit<HeaderCheckboxProps, 'marginLeft'>;
  /** Optional hover actions on the right. */
  actions?: (hovered: boolean) => React.ReactNode;
  onContextMenu?: (e: React.MouseEvent) => void;
}

/** A sub-partition header inside a repository (Simplified mode): Merge Conflicts, Current changes, Secondary changes, Previous commit. */
export function PartitionHeader({
  title, count, countLabel, collapsed, onToggle, hint, padLeft = 20, topBorder = false, accentColor, checkbox, actions, onContextMenu,
}: PartitionHeaderProps) {
  const [hovered, setHovered] = useState(false);

  return (
    <div
      style={{
        ...styles.header,
        paddingLeft: `${padLeft}px`,
        ...(topBorder ? { borderTop: '1px solid var(--vscode-panel-border)' } : {}),
        ...(accentColor ? { borderLeft: `2px solid ${accentColor}`, paddingLeft: `${Math.max(0, padLeft - 2)}px` } : {}),
      }}
      onClick={onToggle}
      onContextMenu={onContextMenu ? e => { e.preventDefault(); onContextMenu(e); } : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      title={hint}
    >
      {checkbox && <HeaderCheckbox {...checkbox} marginLeft={0} />}
      <Codicon name={collapsed ? 'chevron-right' : 'chevron-down'} style={styles.chevron} />
      <span style={accentColor ? { ...styles.title, color: accentColor } : styles.title}>{title}</span>
      {actions && <div style={styles.actions}>{actions(hovered)}</div>}
      <span style={styles.count}>{countLabel ?? count}</span>
    </div>
  );
}

/** Per-repo sub-header inside a multi-repo PartitionSection (optional checkbox, color dot, hover actions). */
function PartitionRepoRow({
  repoName, repoColor, padLeft, checkbox, countLabel, actions, onContextMenu,
}: {
  repoName: string;
  repoColor?: string;
  padLeft: number;
  checkbox?: Omit<HeaderCheckboxProps, 'marginLeft'>;
  countLabel?: React.ReactNode;
  actions?: (hovered: boolean) => React.ReactNode;
  onContextMenu?: (e: React.MouseEvent) => void;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      style={{ ...styles.repoRow, paddingLeft: `${padLeft}px` }}
      onContextMenu={onContextMenu ? e => { e.preventDefault(); onContextMenu(e); } : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {checkbox && <HeaderCheckbox {...checkbox} marginLeft={0} />}
      {repoColor && <span style={styles.repoDot(repoColor)} />}
      <span style={styles.repoName}>{repoName}</span>
      {actions && <div style={styles.actions}>{actions(hovered)}</div>}
      {countLabel !== undefined && <span style={styles.count}>{countLabel}</span>}
    </div>
  );
}

/** Fades secondary partitions (Previous commit, Secondary changes) so primary changes stay easier to scan. */
export const dimmedPartitionStyle: React.CSSProperties = { opacity: 0.55 };

export interface PartitionSectionProps extends PartitionTreeProps {
  title: string;
  hint: string;
  collapseKey: string;
  /** Folder collapse scope prefix (e.g. `amend:`, `excluded:`). */
  collapseScope: string;
  groups: PartitionGroup[];
  showRepoName: boolean;
  /** VS Code view has no file checkboxes and smaller section indentation; match its tree. */
  layout?: 'checkbox' | 'vscode';
  /** Base left padding for FileTree rows in checkbox layout. */
  fileBasePad?: number;
  topBorder?: boolean;
  hideSelection?: boolean;
  /** Enables bulk-select checkboxes on the section header and per-repo rows in checkbox layout. */
  selectableHeader?: boolean;
  /** Accessible title for the section-level bulk-select checkbox. */
  selectAllTitle?: string;
  dimmed?: boolean;
  /** Optional accent color for section left border and title. */
  accentColor?: string;
  /** Enables unified right-click menu & hover Rollback/Stage actions on section header and per-repo rows. */
  enableGroupActions?: boolean;
  /** Shows `Stage All` alongside `Rollback All` in group actions (VS Code layout). */
  allowStageActions?: boolean;
  /** Optional custom hover actions on section header (used when `enableGroupActions` is false, e.g. Merge Conflicts). */
  renderCustomSectionActions?: (allGroups: PartitionGroup[], hovered: boolean) => React.ReactNode;
  /** Optional custom hover actions on multi-repo sub-rows. */
  renderCustomRepoActions?: (group: PartitionGroup, hovered: boolean) => React.ReactNode;
  renderVscodeFileActions: (repoId: string, file: FileStatus, hovered: boolean) => React.ReactNode;
  renderVscodeDirActions?: (repoId: string, files: FileStatus[], hovered: boolean) => React.ReactNode;
}

/**
 * Shared top-level section renderer used by Changelists and VS Code views for
 * secondary file groups (Merge Conflicts, Secondary changes, Previous commit). Reuses
 * `SectionHeaderBar` so height, accent border, and indentation match the primary sections above.
 */
export function PartitionSection({
  title, hint, collapseKey, collapseScope, groups, showRepoName,
  layout = 'checkbox', fileBasePad, topBorder = false, hideSelection = false,
  selectableHeader = false, selectAllTitle, dimmed = true, accentColor,
  enableGroupActions = false, allowStageActions = false,
  renderCustomSectionActions, renderCustomRepoActions,
  renderVscodeFileActions, renderVscodeDirActions,
  isCollapsed, toggleCollapsed, ...tree
}: PartitionSectionProps) {
  const changeSortMode = useCommitStore(s => s.viewAndSort.changeSortMode);
  const visible = groups.filter(g => g.files.length > 0);
  if (visible.length === 0) return null;
  const total = visible.reduce((sum, g) => sum + g.files.length, 0);
  const collapsed = isCollapsed(collapseKey);
  const isVscode = layout === 'vscode';
  const showCheckboxHeader = !isVscode && !hideSelection && selectableHeader;

  // Align multi-repo sub-rows with the parent view:
  // - Changelists selectable: 18px (matches RepoSubGroup checkbox)
  // - Changelists read-only:  22px (matches section chevron)
  // - VS Code:                11px (matches section chevron)
  const repoPadLeft = isVscode ? 11 : showCheckboxHeader ? 18 : 22;
  const vscodeTreeBasePad = showRepoName ? 22 : 14;

  const totalSelected = showCheckboxHeader
    ? visible.reduce((sum, g) => sum + g.files.filter(f => tree.isFileSelected(g.repoId, f.path)).length, 0)
    : 0;
  const allSelected = total > 0 && totalSelected === total;
  const someSelected = totalSelected > 0 && !allSelected;

  const toggleAllGroups = () => {
    for (const g of visible) {
      tree.onSetFiles(g.repoId, g.files.map(f => f.path), !allSelected);
    }
  };

  const isRowSelected = (file: FileStatus) =>
    (tree.selectedFile?.repoId === file.repoId && tree.selectedFile.path === file.path) ||
    (tree.multiSelectedFiles?.some(f => f.repoId === file.repoId && f.path === file.path) ?? false);

  const isRowContextActive = (file: FileStatus) =>
    tree.ctxFile?.repoId === file.repoId && tree.ctxFile.path === file.path;

  const handleOpenRow = (file: FileStatus, e: React.MouseEvent) => {
    if (file.status === 'submodule') return;
    if ((e.metaKey || e.ctrlKey) && tree.onMultiSelect) {
      e.stopPropagation();
      tree.onMultiSelect(file);
      return;
    }
    tree.onSelectFile(file);
  };

  const allVisibleFiles = visible.flatMap(g => g.files);

  return (
    <div style={dimmed ? dimmedPartitionStyle : undefined}>
      <FileGroupContextSlot files={allVisibleFiles} allowStage={allowStageActions} disabled={!enableGroupActions}>
        {({ onContextMenu, renderActions }) => (
          <SectionHeaderBar
            title={title}
            collapsed={collapsed}
            onToggle={() => toggleCollapsed(collapseKey)}
            onContextMenu={enableGroupActions ? onContextMenu : undefined}
            topBorder={topBorder}
            hint={hint}
            accentColor={accentColor}
            checkbox={showCheckboxHeader ? {
              checked: allSelected,
              indeterminate: someSelected,
              title: selectAllTitle,
              onToggle: toggleAllGroups,
            } : undefined}
            // In Changelists without a checkbox (Previous commit / Merge Conflicts), 3px left border + 19px = 22px
            // so the chevron aligns vertically with Changes / Secondary changes / Unchanged.
            chevronPadLeft={!isVscode && !showCheckboxHeader ? 19 : undefined}
            right={hovered => (
              <>
                {enableGroupActions ? renderActions(hovered) : renderCustomSectionActions?.(visible, hovered)}
                {showCheckboxHeader ? (
                  <CountBadge variant="pill" active={totalSelected > 0}>
                    {totalSelected}/{total}
                  </CountBadge>
                ) : (
                  <CountBadge variant="pill">{total}</CountBadge>
                )}
              </>
            )}
          />
        )}
      </FileGroupContextSlot>
      {!collapsed && visible.map(g => {
        const repoSelected = showCheckboxHeader
          ? g.files.filter(f => tree.isFileSelected(g.repoId, f.path)).length
          : 0;
        const repoAllSelected = g.files.length > 0 && repoSelected === g.files.length;
        const repoSomeSelected = repoSelected > 0 && !repoAllSelected;

        return (
          <div key={g.repoId}>
            {showRepoName && (
              <FileGroupContextSlot files={g.files} allowStage={allowStageActions} disabled={!enableGroupActions}>
                {({ onContextMenu, renderActions }) => (
                  <PartitionRepoRow
                    repoName={g.repoName}
                    repoColor={g.repoColor}
                    padLeft={repoPadLeft}
                    onContextMenu={enableGroupActions ? onContextMenu : undefined}
                    checkbox={showCheckboxHeader ? {
                      checked: repoAllSelected,
                      indeterminate: repoSomeSelected,
                      onToggle: () => tree.onSetFiles(g.repoId, g.files.map(f => f.path), !repoAllSelected),
                    } : undefined}
                    countLabel={showCheckboxHeader ? `${repoSelected}/${g.files.length}` : g.files.length}
                    actions={enableGroupActions
                      ? renderActions
                      : renderCustomRepoActions ? hovered => renderCustomRepoActions(g, hovered) : undefined}
                  />
                )}
              </FileGroupContextSlot>
            )}
            {isVscode ? (
              <GenericFileTree<FileStatus>
                files={tree.viewMode === 'flat' ? sortChanges(g.files, changeSortMode) : g.files}
                viewMode={tree.viewMode}
                basePad={vscodeTreeBasePad}
                flatNoSpacer
                iconTheme={tree.iconTheme}
                statusColor={statusColor}
                statusLetter={statusLetter}
                isDirOpen={dirPath => !isCollapsed(`${collapseScope}${g.repoId}:${dirPath}`)}
                toggleDir={dirPath => toggleCollapsed(`${collapseScope}${g.repoId}:${dirPath}`)}
                isFileSelected={isRowSelected}
                isFileContextActive={isRowContextActive}
                onOpenFile={handleOpenRow}
                onContextMenuFile={(e, file) => tree.onContextMenu(e, file)}
                onContextMenuDir={(e, dirPath, files) => tree.onFolderContextMenu(e, g.repoId, dirPath, files)}
                isDirContextActive={dirPath => tree.activeFolderPath === dirPath}
                renderFileActions={(file, hovered) => renderVscodeFileActions(g.repoId, file, hovered)}
                renderDirActions={renderVscodeDirActions
                  ? (dirFiles, hovered) => renderVscodeDirActions(g.repoId, dirFiles, hovered)
                  : undefined}
              />
            ) : (
              <FileTree
                repoId={g.repoId}
                files={g.files}
                viewMode={tree.viewMode}
                basePad={fileBasePad}
                iconTheme={tree.iconTheme}
                selectedFile={tree.selectedFile}
                ctxFile={tree.ctxFile}
                onSelect={tree.onSelectFile}
                onToggleFile={tree.onToggleFile}
                onSetFiles={tree.onSetFiles}
                isFileSelected={tree.isFileSelected}
                isCollapsed={isCollapsed}
                toggleCollapsed={toggleCollapsed}
                onContextMenu={tree.onContextMenu}
                onFolderContextMenu={tree.onFolderContextMenu}
                onOpenFile={tree.onOpenFile}
                onRollback={tree.onRollback}
                onResolveMerge={tree.onResolveMerge}
                onStageFile={tree.onStageFile}
                activeFolderPath={tree.activeFolderPath}
                onMultiSelect={tree.onMultiSelect}
                multiSelectedFiles={tree.multiSelectedFiles}
                hideSelection={hideSelection}
                collapseScope={collapseScope}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

const styles = {
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    height: '22px',
    padding: '0 8px 0 20px',
    cursor: 'pointer',
    userSelect: 'none' as const,
    fontSize: '11px',
    fontWeight: 600,
    letterSpacing: '0.04em',
    textTransform: 'uppercase' as const,
    color: 'var(--vscode-descriptionForeground)',
    background: 'color-mix(in srgb, var(--vscode-foreground) 4%, transparent)',
  } as React.CSSProperties,
  chevron: { fontSize: '12px', opacity: 0.7, flexShrink: 0 } as React.CSSProperties,
  title: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const } as React.CSSProperties,
  actions: { display: 'flex', alignItems: 'center', gap: '0', flexShrink: 0 } as React.CSSProperties,
  count: { opacity: 0.75, fontVariantNumeric: 'tabular-nums' as const, flexShrink: 0, fontSize: '10px' } as React.CSSProperties,
  repoRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    height: '22px',
    padding: '0 8px 0 18px',
    fontSize: '11px',
    fontWeight: 600,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.04em',
    opacity: 0.85,
  } as React.CSSProperties,
  repoDot: (color: string): React.CSSProperties => ({
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    background: color,
    flexShrink: 0,
  }),
  repoName: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,
};
