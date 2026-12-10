import React, { useEffect, useRef, useState } from 'react';
import * as l10n from '@vscode/l10n';
import type { RepoStatus } from '../../shared/types';
import { Codicon } from '../../shared/Codicon';
import { OpenChangesBtn } from '../../shared/OpenChangesBtn';

/** Display name for a repository row: linked worktrees show the main worktree's folder name. */
export function formatRepoDisplayName(repoName: string, isWorktree?: boolean, mainWorktreePath?: string): string {
  return isWorktree && mainWorktreePath ? mainWorktreePath.split('/').pop() ?? repoName : repoName;
}

// ── Header checkbox ──────────────────────────────────────────────────────────

export interface HeaderCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  marginLeft: number;
  title?: string;
  onToggle: () => void;
}

export function HeaderCheckbox({ checked, indeterminate = false, disabled = false, marginLeft, title, onToggle }: HeaderCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={() => {}}
      onClick={e => {
        e.stopPropagation();
        if (!disabled) onToggle();
      }}
      title={disabled ? undefined : title}
      style={{
        margin: `0 0 0 ${marginLeft}px`,
        flexShrink: 0,
        accentColor: 'var(--vscode-button-background)',
        cursor: disabled ? 'default' : 'pointer',
        ...(disabled ? { opacity: 0.3, pointerEvents: 'none' as const } : {}),
      }}
    />
  );
}

// ── Count badge ──────────────────────────────────────────────────────────────

export interface CountBadgeProps {
  children: React.ReactNode;
  /** `pill`: theme badge fill when active; `subtle`: muted text; `vscodeRepo`: compact muted count. */
  variant: 'pill' | 'subtle' | 'vscodeRepo';
  active?: boolean;
}

export function CountBadge({ children, variant, active = true }: CountBadgeProps) {
  if (variant === 'vscodeRepo') {
    return <span style={styles.vscodeRepoCount}>{children}</span>;
  }
  if (variant === 'subtle') {
    return <span style={styles.subtleCount(active)}>{children}</span>;
  }
  return <span style={styles.pillCount(active)}>{children}</span>;
}

// ── Section header (Changelists & VS Code sections) ──────────────────────────

export interface SectionHeaderBarProps {
  title: string;
  collapsed: boolean;
  onToggle: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  topBorder?: boolean;
  /** Tooltip shown on hover over the header bar. */
  hint?: string;
  /** Leading checkbox (Changelists view); when set, left padding tightens to align with the checkbox. */
  checkbox?: Omit<HeaderCheckboxProps, 'marginLeft'>;
  /** Explicit left padding (px) on the main area when no checkbox is present (e.g. 19px to align a read-only Changelist section chevron with checkboxed sections). */
  chevronPadLeft?: number;
  /** Optional accent color for the left stripe and title (e.g. conflict highlight). */
  accentColor?: string;
  /** Right-side controls (hover actions, count badge). Receives hover state of the whole header row. */
  right?: (hovered: boolean) => React.ReactNode;
}

export function SectionHeaderBar({
  title, collapsed, onToggle, onContextMenu, topBorder = false, hint, checkbox, chevronPadLeft, accentColor, right,
}: SectionHeaderBarProps) {
  const [hovered, setHovered] = useState(false);

  return (
    <div
      style={{
        ...styles.sectionHeader,
        ...(accentColor ? { borderLeftColor: accentColor } : {}),
        ...(topBorder ? { borderTop: '1px solid var(--vscode-panel-border)' } : {}),
      }}
      onContextMenu={onContextMenu ? e => { e.preventDefault(); onContextMenu(e); } : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      title={hint}
    >
      {checkbox && <HeaderCheckbox {...checkbox} marginLeft={3} />}
      <div
        style={{
          ...styles.headerMain,
          gap: checkbox ? '5px' : '4px',
          padding: checkbox ? '3px 8px 3px 4px' : `3px 8px 3px ${chevronPadLeft ?? 8}px`,
        }}
        onClick={onToggle}
      >
        <Codicon name={collapsed ? 'chevron-right' : 'chevron-down'} style={styles.chevron} />
        <span style={accentColor ? { ...styles.sectionTitle, color: accentColor } : styles.sectionTitle}>{title}</span>
        {right && <div style={styles.rightGroup}>{right(hovered)}</div>}
      </div>
    </div>
  );
}

// ── Repo header row (Simplified, Changelists, VS Code) ───────────────────────

export interface RepoHeaderRowProps {
  repoName: string;
  repoColor: string;
  singleRepo?: boolean;
  isSubmodule?: boolean;
  submodulePath?: string;
  isWorktree?: boolean;
  mainWorktreePath?: string;
  collapsed?: boolean;
  onToggle?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  /**
   * How the chevron slot renders:
   * - `toggle`: normal collapsible chevron
   * - `closed`: always shows a closed chevron (Changelist Unchanged repos)
   * - `spacer`: reserves 12px empty space (VS Code Unchanged repos)
   * - `none`: omits the chevron slot (SingleRepoHeader)
   */
  chevronMode?: 'toggle' | 'closed' | 'spacer' | 'none';
  showDot?: boolean;
  checkbox?: HeaderCheckboxProps;
  /** Left padding on the main clickable area when no checkbox is shown. Defaults to 8px (`4px` with checkbox). */
  mainPaddingLeft?: number;
  /** Right padding on the main clickable area. Defaults to 8px. */
  mainPaddingRight?: number;
  /** Right-side controls rendered inside the header. Receives the row's hover state. */
  right?: (hovered: boolean) => React.ReactNode;
  /** Renders `right` as a sibling after the clickable main area (VS Code mode), with 8px right padding. */
  rightOutsideMain?: boolean;
}

export function RepoHeaderRow({
  repoName, repoColor, singleRepo = false, isSubmodule, submodulePath, isWorktree, mainWorktreePath,
  collapsed = false, onToggle, onContextMenu,
  chevronMode = 'toggle', showDot = !singleRepo, checkbox,
  mainPaddingLeft, mainPaddingRight = 8, right, rightOutsideMain = false,
}: RepoHeaderRowProps) {
  const [hovered, setHovered] = useState(false);
  const padLeft = mainPaddingLeft ?? (checkbox ? 4 : 8);
  const clickable = !!onToggle;

  return (
    <div
      style={styles.repoHeader(repoColor, singleRepo)}
      onContextMenu={onContextMenu ? e => { e.preventDefault(); onContextMenu(e); } : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {checkbox && <HeaderCheckbox {...checkbox} />}
      <div
        style={{
          ...styles.headerMain,
          padding: `3px ${rightOutsideMain ? 0 : mainPaddingRight}px 3px ${padLeft}px`,
          cursor: clickable ? 'pointer' : 'default',
        }}
        onClick={onToggle}
      >
        {chevronMode === 'toggle' && (
          <Codicon name={collapsed ? 'chevron-right' : 'chevron-down'} style={styles.chevron} />
        )}
        {chevronMode === 'closed' && (
          <Codicon name="chevron-right" style={styles.chevron} />
        )}
        {chevronMode === 'spacer' && <span style={{ width: '12px', flexShrink: 0 }} />}
        {showDot && <span style={styles.dot(repoColor)} />}
        <span style={styles.repoName}>{formatRepoDisplayName(repoName, isWorktree, mainWorktreePath)}</span>
        {isSubmodule && (
          <Codicon
            name="package"
            style={styles.submoduleIcon}
            title={submodulePath ? l10n.t('Submodule: {0}', submodulePath) : l10n.t('Submodule')}
          />
        )}
        {right && !rightOutsideMain && <div style={styles.rightGroup}>{right(hovered)}</div>}
      </div>
      {right && rightOutsideMain && <div style={styles.outsideRightGroup}>{right(hovered)}</div>}
    </div>
  );
}

// ── Single-repo top header (Changelists & VS Code single-repo workspace) ─────

export interface SingleRepoHeaderProps {
  repoStatus: RepoStatus;
  repoName: string;
  repoColor: string;
  isSubmodule?: boolean;
  submodulePath?: string;
  isWorktree?: boolean;
  mainWorktreePath?: string;
  onRepoContextMenu: (e: React.MouseEvent, repoId: string) => void;
  onOpenAllChanges: (repoId: string) => void;
  hideOpenChanges?: boolean;
}

export function SingleRepoHeader({
  repoStatus, repoName, repoColor, isSubmodule, submodulePath, isWorktree, mainWorktreePath,
  onRepoContextMenu, onOpenAllChanges, hideOpenChanges,
}: SingleRepoHeaderProps) {
  const repoId = repoStatus.repoId;
  return (
    <RepoHeaderRow
      repoName={repoName}
      repoColor={repoColor}
      singleRepo
      chevronMode="none"
      showDot={false}
      isSubmodule={isSubmodule}
      submodulePath={submodulePath}
      isWorktree={isWorktree}
      mainWorktreePath={mainWorktreePath}
      onContextMenu={e => onRepoContextMenu(e, repoId)}
      right={hideOpenChanges ? undefined : hovered => (
        <OpenChangesBtn visible={hovered} onClick={e => { e.stopPropagation(); onOpenAllChanges(repoId); }} />
      )}
    />
  );
}

// ── Empty notice ─────────────────────────────────────────────────────────────

export function EmptyChangesNotice({ text, withBorder = false }: { text: string; withBorder?: boolean }) {
  return (
    <div style={{ ...styles.emptyNotice, ...(withBorder ? { borderBottom: '1px solid var(--vscode-panel-border)' } : {}) }}>
      {text}
    </div>
  );
}

// ── Styles ───────────────────────────────────────────────────────────────────

const styles = {
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    background: 'var(--vscode-sideBarSectionHeader-background, rgba(128,128,128,0.12))',
    borderLeft: '3px solid var(--vscode-focusBorder, var(--vscode-button-background, #007acc))',
    borderBottom: '1px solid var(--vscode-panel-border)',
    cursor: 'default',
    height: '26px',
    boxSizing: 'border-box',
  } as React.CSSProperties,

  repoHeader: (color: string, singleRepo: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    background: singleRepo
      ? 'color-mix(in srgb, var(--vscode-foreground) 7%, var(--vscode-sideBar-background))'
      : `color-mix(in srgb, ${color} 8%, var(--vscode-sideBar-background))`,
    height: '26px',
    boxSizing: 'border-box',
    minWidth: 0,
    borderBottom: '1px solid var(--vscode-panel-border)',
    position: 'sticky',
    top: 0,
    zIndex: 1,
  }),

  headerMain: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    cursor: 'pointer',
    flex: 1,
    fontSize: '11px',
    fontWeight: 'bold' as const,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
    color: 'var(--vscode-foreground)',
    userSelect: 'none' as const,
    minWidth: 0,
    overflow: 'hidden',
  } as React.CSSProperties,

  chevron: {
    fontSize: '12px',
    opacity: 0.7,
    flexShrink: 0,
  } as React.CSSProperties,

  dot: (color: string): React.CSSProperties => ({
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    background: color,
    flexShrink: 0,
  }),

  sectionTitle: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    flex: 1,
    minWidth: '20px',
  } as React.CSSProperties,

  repoName: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    flexShrink: 10,
    minWidth: '20px',
  } as React.CSSProperties,

  submoduleIcon: {
    fontSize: '14px',
    flexShrink: 0,
    opacity: 0.75,
    color: 'var(--vscode-foreground)',
  } as React.CSSProperties,

  rightGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '2px',
    marginLeft: 'auto',
    flexShrink: 0,
  } as React.CSSProperties,

  outsideRightGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '0',
    flexShrink: 0,
    paddingRight: '8px',
  } as React.CSSProperties,

  pillCount: (active: boolean): React.CSSProperties => ({
    background: active ? 'var(--vscode-badge-background)' : 'transparent',
    color: active ? 'var(--vscode-badge-foreground)' : 'var(--vscode-foreground)',
    borderRadius: '10px',
    padding: active ? '1px 6px' : '0',
    fontSize: '10px',
    fontWeight: 'bold',
    flexShrink: 0,
    minWidth: active ? '18px' : undefined,
    textAlign: 'center',
    opacity: active ? 1 : 0.4,
    marginLeft: active ? '4px' : undefined,
  }),

  subtleCount: (active: boolean): React.CSSProperties => ({
    background: 'transparent',
    color: 'var(--vscode-foreground)',
    borderRadius: '8px',
    padding: '0',
    fontSize: '10px',
    fontWeight: 'bold',
    flexShrink: 0,
    opacity: active ? 0.8 : 0.35,
  }),

  vscodeRepoCount: {
    fontSize: '10px',
    opacity: 0.5,
    fontWeight: 'normal',
    textTransform: 'none',
    letterSpacing: 0,
    flexShrink: 0,
    minWidth: '14px',
    textAlign: 'center',
    marginLeft: '6px',
  } as React.CSSProperties,

  emptyNotice: {
    padding: '12px 8px',
    fontSize: '12px',
    color: 'var(--vscode-foreground)',
    opacity: 0.4,
    textAlign: 'center' as const,
  } as React.CSSProperties,
};
