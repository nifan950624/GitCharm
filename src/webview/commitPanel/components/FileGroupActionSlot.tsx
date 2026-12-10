import React, { createContext, useCallback, useContext, useState } from 'react';
import * as l10n from '@vscode/l10n';
import type { FileStatus } from '../../shared/types';
import { plural } from '../../shared/l10n';
import { InlineIconBtn } from '../../shared/InlineIconBtn';
import { ContextMenu, type ContextMenuEntry } from './ContextMenu';

export interface FileGroupContextTarget {
  files: FileStatus[];
  /** Shows `Stage All` (VS Code layout) instead of `Add to Git` (checkbox layouts). */
  allowStage?: boolean;
}

interface FileGroupActionsContextValue {
  openContextMenu: (e: React.MouseEvent, target: FileGroupContextTarget) => void;
  rollback: (files: FileStatus[]) => void;
  stageFiles?: (files: FileStatus[]) => void;
}

const FileGroupActionsContext = createContext<FileGroupActionsContextValue | null>(null);

function workingFilesOf(files: FileStatus[]): FileStatus[] {
  return files.filter(f => !f.amendOnly && f.status !== 'submodule');
}

function groupByRepo(files: FileStatus[]): Map<string, string[]> {
  const byRepo = new Map<string, string[]>();
  for (const f of files) {
    let list = byRepo.get(f.repoId);
    if (!list) { list = []; byRepo.set(f.repoId, list); }
    list.push(f.path);
  }
  return byRepo;
}

export interface FileGroupActionsProviderProps {
  onRollback: (files: FileStatus[]) => void;
  onStageFiles: (repoId: string, paths: string[]) => void;
  onShelveFiles: (repoId: string, paths: string[]) => void;
  onAddToGitignore: (files: FileStatus[]) => void;
  onRefresh: () => void;
  children: React.ReactNode;
}

/**
 * Provides unified right-click context menu and quick actions (`Rollback All` / `Stage All`)
 * for any file-group header or row wrapped in `FileGroupContextSlot`.
 */
export function FileGroupActionsProvider({
  onRollback, onStageFiles, onShelveFiles, onAddToGitignore, onRefresh, children,
}: FileGroupActionsProviderProps) {
  const [menu, setMenu] = useState<{ x: number; y: number; files: FileStatus[]; allowStage: boolean } | null>(null);

  const stageGroup = useCallback((files: FileStatus[]) => {
    const working = workingFilesOf(files);
    for (const [repoId, paths] of groupByRepo(working)) {
      if (paths.length > 0) onStageFiles(repoId, paths);
    }
  }, [onStageFiles]);

  const openContextMenu = useCallback((e: React.MouseEvent, target: FileGroupContextTarget) => {
    const working = workingFilesOf(target.files);
    if (working.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, files: working, allowStage: !!target.allowStage });
  }, []);

  const handleSelect = useCallback((id: string) => {
    if (!menu) return;
    const { files } = menu;
    switch (id) {
      case 'stage-all':
        stageGroup(files);
        break;
      case 'rollback':
        onRollback(files);
        break;
      case 'shelve':
        for (const [repoId, paths] of groupByRepo(files)) {
          if (paths.length > 0) onShelveFiles(repoId, paths);
        }
        break;
      case 'add-to-git': {
        const untracked = files.filter(f => f.status === 'untracked');
        for (const [repoId, paths] of groupByRepo(untracked)) {
          if (paths.length > 0) onStageFiles(repoId, paths);
        }
        break;
      }
      case 'gitignore':
        onAddToGitignore(files);
        break;
      case 'refresh':
        onRefresh();
        break;
    }
    setMenu(null);
  }, [menu, stageGroup, onRollback, onShelveFiles, onStageFiles, onAddToGitignore, onRefresh]);

  const menuItems: ContextMenuEntry[] = menu ? (() => {
    const n = menu.files.length;
    const hasUntracked = menu.files.some(f => f.status === 'untracked');
    const rollbackLabel = plural(n, l10n.t('Rollback this file'), l10n.t('Rollback {0} files', n));
    return [
      ...(menu.allowStage ? [{ id: 'stage-all', label: l10n.t('Stage All'), icon: 'add' } as ContextMenuEntry] : []),
      { id: 'rollback', label: rollbackLabel, icon: 'discard' },
      { id: 'shelve', label: l10n.t('Shelve Changes'), icon: 'archive' },
      ...(!menu.allowStage && hasUntracked
        ? [{ separator: true } as ContextMenuEntry, { id: 'add-to-git', label: l10n.t('Add to Git'), icon: 'add' } as ContextMenuEntry]
        : []),
      { separator: true },
      { id: 'gitignore', label: l10n.t('Add to .gitignore'), icon: 'exclude' },
      { separator: true },
      { id: 'refresh', label: l10n.t('Refresh'), icon: 'refresh' },
    ];
  })() : [];

  return (
    <FileGroupActionsContext.Provider value={{ openContextMenu, rollback: onRollback, stageFiles: stageGroup }}>
      {children}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onSelect={handleSelect}
          onClose={() => setMenu(null)}
        />
      )}
    </FileGroupActionsContext.Provider>
  );
}

export interface FileGroupQuickActionsProps {
  files: FileStatus[];
  visible: boolean;
  /** Shows `Stage All` next to `Rollback All` (VS Code layout). */
  allowStage?: boolean;
}

/** Unified hover quick-action buttons (`Rollback All`, plus `Stage All` in VS Code layout) for any file-group header. */
export function FileGroupQuickActions({ files, visible, allowStage = false }: FileGroupQuickActionsProps) {
  const ctx = useContext(FileGroupActionsContext);
  const working = workingFilesOf(files);
  if (!ctx || working.length === 0) return null;

  return (
    <>
      <InlineIconBtn
        icon="discard"
        title={l10n.t('Rollback All')}
        visible={visible}
        onClick={e => { e.stopPropagation(); ctx.rollback(working); }}
      />
      {allowStage && ctx.stageFiles && (
        <InlineIconBtn
          icon="add"
          title={l10n.t('Stage All')}
          visible={visible}
          onClick={e => { e.stopPropagation(); ctx.stageFiles!(working); }}
        />
      )}
    </>
  );
}

export interface FileGroupSlotApi {
  onContextMenu: (e: React.MouseEvent) => void;
  renderActions: (hovered: boolean) => React.ReactNode;
}

export interface FileGroupContextSlotProps {
  files: FileStatus[];
  /** Shows `Stage All` in both hover actions and right-click menu (VS Code layout). */
  allowStage?: boolean;
  /** Disables right-click menu attachment (e.g. read-only partitions). */
  disabled?: boolean;
  /**
   * Either plain children (wrapped with an `onContextMenu` container) or a render-prop
   * receiving `{ onContextMenu, renderActions }` for direct wiring into header components.
   */
  children: React.ReactNode | ((slot: FileGroupSlotApi) => React.ReactNode);
}

/**
 * Reusable slot component that attaches the unified file-group right-click menu and
 * hover quick actions (`Rollback All` / `Stage All`) to any header or row.
 */
export function FileGroupContextSlot({
  files, allowStage = false, disabled = false, children,
}: FileGroupContextSlotProps) {
  const ctx = useContext(FileGroupActionsContext);

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    if (disabled || !ctx) return;
    ctx.openContextMenu(e, { files, allowStage });
  }, [disabled, ctx, files, allowStage]);

  const renderActions = useCallback((hovered: boolean) => (
    disabled ? null : <FileGroupQuickActions files={files} visible={hovered} allowStage={allowStage} />
  ), [disabled, files, allowStage]);

  if (typeof children === 'function') {
    return <>{children({ onContextMenu, renderActions })}</>;
  }

  return (
    <div onContextMenu={disabled ? undefined : onContextMenu}>
      {children}
    </div>
  );
}
