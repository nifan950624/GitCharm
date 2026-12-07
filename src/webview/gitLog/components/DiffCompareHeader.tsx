import React, { useState } from 'react';
import * as l10n from '@vscode/l10n';
import { Codicon } from '../../shared/Codicon';
import { COMPARE_SIDE_COLORS } from './CompareVennIcon';
import type { PathCompareSides } from './WorkingTreeBranchDiff';

interface Props {
  sides: PathCompareSides;
  /** The displayed sides differ from the comparison currently shown. */
  pending: boolean;
  onPickRef: (side: 'left' | 'right') => void;
  onPickPath: (side: 'left' | 'right') => void;
  onConfirm: () => void;
}

/** One card: the two sides, then the diff button that applies the selection. */
export function DiffCompareHeader({ sides, pending, onPickRef, onPickPath, onConfirm }: Props) {
  const leftName = sideName(sides.leftRef, sides.leftLabel);
  const rightName = sideName(sides.rightRef, sides.rightLabel);
  return (
    <div style={styles.card}>
      <SideRow
        accent={COMPARE_SIDE_COLORS.target}
        refName={sides.leftRef}
        label={sides.leftLabel}
        path={sides.leftRoot}
        onPickRef={() => onPickRef('left')}
        onPickPath={() => onPickPath('left')}
      />
      <SideRow
        accent={COMPARE_SIDE_COLORS.base}
        refName={sides.rightRef}
        label={sides.rightLabel}
        path={sides.rightRoot}
        onPickRef={() => onPickRef('right')}
        onPickPath={() => onPickPath('right')}
      />
      <ConfirmButton
        pending={pending}
        title={`${leftName} ↔ ${rightName}`}
        onConfirm={onConfirm}
      />
    </div>
  );
}

function sideName(refName: string, label: string): string {
  return refName ? label || refName : l10n.t('Working Tree');
}

function shortPath(path: string): string {
  if (!path) return '.';
  const parts = path.split('/').filter(Boolean);
  return parts[parts.length - 1] || '.';
}

function SideRow({ accent, refName, label, path, onPickRef, onPickPath }: {
  accent: string;
  refName: string;
  label: string;
  path: string;
  onPickRef: () => void;
  onPickPath: () => void;
}) {
  const shownRef = sideName(refName, label);
  const fullPath = path || l10n.t('Whole repository');
  return (
    <div style={styles.side}>
      <span style={{ ...styles.bar, background: accent }} />
      <Segment
        icon={refName ? 'git-branch' : 'files'}
        text={shownRef}
        title={shownRef}
        accent={accent}
        locked={!refName}
        onClick={onPickRef}
      />
      <span style={styles.sep} aria-hidden="true">/</span>
      <Segment
        icon="folder"
        text={shortPath(path)}
        title={fullPath}
        accent={accent}
        onClick={onPickPath}
      />
    </div>
  );
}

function Segment({ icon, text, title, accent, locked, onClick }: {
  icon: string;
  text: string;
  title: string;
  accent: string;
  locked?: boolean;
  onClick: () => void;
}) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      title={title}
      disabled={locked}
      style={{
        ...styles.segment,
        cursor: locked ? 'default' : 'pointer',
        background: !locked && hover ? 'var(--vscode-toolbar-hoverBackground)' : 'transparent',
      }}
      onClick={locked ? undefined : onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <Codicon name={icon} style={{ fontSize: '13px', flexShrink: 0, color: accent }} />
      <span style={{ ...styles.segmentText, color: accent }}>{text}</span>
      {!locked && <Codicon name="chevron-down" style={{ fontSize: '10px', opacity: 0.55, flexShrink: 0, color: 'var(--vscode-foreground)' }} />}
    </button>
  );
}

function ConfirmButton({ pending, title, onConfirm }: { pending: boolean; title: string; onConfirm: () => void }) {
  const [hover, setHover] = useState(false);
  const label = l10n.t('Show Diff');
  return (
    <button
      type="button"
      style={{
        ...styles.confirm,
        background: pending
          ? 'var(--vscode-button-background)'
          : hover
            ? 'var(--vscode-toolbar-hoverBackground)'
            : 'var(--vscode-sideBar-background)',
        color: pending ? 'var(--vscode-button-foreground)' : 'var(--vscode-foreground)',
        borderColor: pending ? 'var(--vscode-button-background)' : 'var(--vscode-panel-border)',
      }}
      title={title ? `${title}\n${label}` : label}
      aria-label={label}
      onClick={onConfirm}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span style={styles.confirmText}>{label}</span>
    </button>
  );
}

const styles = {
  card: {
    flex: 1,
    minWidth: 0,
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: '6px',
    overflow: 'hidden',
    background: 'var(--vscode-input-background)',
  },
  side: {
    display: 'flex',
    alignItems: 'center',
    height: '28px',
    padding: '0 6px 0 8px',
    gap: '2px',
    minWidth: 0,
  },
  bar: {
    width: '3px',
    height: '14px',
    borderRadius: '2px',
    flexShrink: 0,
    marginRight: '4px',
  },
  segment: {
    display: 'flex',
    alignItems: 'center',
    gap: '3px',
    flex: '0 1 auto',
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
    padding: '2px 4px',
    border: 'none',
    borderRadius: '3px',
    color: 'var(--vscode-foreground)',
    fontSize: '12px',
    fontWeight: 600,
    fontFamily: 'var(--vscode-font-family)',
    cursor: 'pointer',
  } as React.CSSProperties,
  segmentText: {
    flex: '0 1 auto',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    minWidth: 0,
  },
  sep: {
    flexShrink: 0,
    opacity: 0.45,
    fontSize: '12px',
    lineHeight: 1,
    margin: '0 1px',
  },
  confirm: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    width: '100%',
    height: '24px',
    padding: '0 8px',
    border: 'none',
    borderTop: '1px solid var(--vscode-panel-border)',
    fontSize: '12px',
    fontFamily: 'var(--vscode-font-family)',
    cursor: 'pointer',
  } as React.CSSProperties,
  confirmText: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    minWidth: 0,
  },
};
