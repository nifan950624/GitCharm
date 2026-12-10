import React from 'react';
import * as l10n from '@vscode/l10n';
import type { FileStatus } from '../../shared/types';
import type { ViewMode } from '../store/commitStore';
import type { IconThemeData } from '../../../host/types/messages';
import { Codicon } from '../../shared/Codicon';
import { FileTree } from './FileTree';

export interface AmendGroup {
  repoId: string;
  repoName: string;
  files: FileStatus[];
}

interface TreeProps {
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
  activeFolderPath?: string | null;
  onMultiSelect?: (file: FileStatus) => void;
  multiSelectedFiles?: FileStatus[];
}

interface PartitionHeaderProps {
  title: string;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
  hint?: string;
}

/** A labeled block inside one repository: previous commit, or the current changes. */
export function PartitionHeader({ title, count, collapsed, onToggle, hint }: PartitionHeaderProps) {
  return (
    <div style={styles.header} onClick={onToggle} title={hint}>
      <Codicon name={collapsed ? 'chevron-right' : 'chevron-down'} style={styles.chevron} />
      <span style={styles.title}>{title}</span>
      <span style={styles.count}>{count}</span>
    </div>
  );
}

interface SectionProps extends TreeProps {
  groups: AmendGroup[];
  showRepoName: boolean;
}

/**
 * Files already in the commit being amended. Shown apart from the working tree so
 * choosing what to include only happens in the current-changes list.
 */
export function AmendPartition({ groups, showRepoName, isCollapsed, toggleCollapsed, ...tree }: SectionProps) {
  const visible = groups.filter(g => g.files.length > 0);
  if (visible.length === 0) return null;
  const total = visible.reduce((sum, g) => sum + g.files.length, 0);
  const collapsed = isCollapsed('amend-section');
  return (
    <div style={previousCommitStyle}>
      <PartitionHeader
        title={l10n.t('Previous commit')}
        count={total}
        collapsed={collapsed}
        onToggle={() => toggleCollapsed('amend-section')}
        hint={l10n.t('Files already in the commit you are amending. They stay in it, and are not part of the selection above.')}
      />
      {!collapsed && visible.map(g => (
        <div key={g.repoId}>
          {showRepoName && <div style={styles.repoName}>{g.repoName}</div>}
          <FileTree
            repoId={g.repoId}
            files={g.files}
            viewMode={tree.viewMode}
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
            activeFolderPath={tree.activeFolderPath}
            onMultiSelect={tree.onMultiSelect}
            multiSelectedFiles={tree.multiSelectedFiles}
            hideSelection
            collapseScope="amend:"
          />
        </div>
      ))}
    </div>
  );
}

/** Fades the whole previous-commit block so the current changes stay easier to scan. */
export const previousCommitStyle: React.CSSProperties = { opacity: 0.55 };

const styles = {
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    height: '22px',
    padding: '0 8px 0 22px',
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
  count: { opacity: 0.75, fontVariantNumeric: 'tabular-nums' as const } as React.CSSProperties,
  repoName: {
    padding: '2px 8px 2px 28px',
    fontSize: '11px',
    fontWeight: 600,
    opacity: 0.8,
  } as React.CSSProperties,
};
