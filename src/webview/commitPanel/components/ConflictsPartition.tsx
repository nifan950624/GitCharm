import React from 'react';
import * as l10n from '@vscode/l10n';
import { InlineIconBtn } from '../../shared/InlineIconBtn';
import {
  PartitionSection,
  type PartitionGroup,
  type PartitionTreeProps,
} from './PartitionSection';

export type ConflictGroup = PartitionGroup;
export const CONFLICTS_SECTION_COLLAPSE_KEY = 'conflicts-section';
export const CONFLICT_ACCENT_COLOR = 'var(--vscode-gitDecoration-conflictingResourceForeground)';

interface Props extends PartitionTreeProps {
  groups: ConflictGroup[];
  showRepoName: boolean;
  layout?: 'checkbox' | 'vscode';
  fileBasePad?: number;
  onStageFiles?: (repoId: string, paths: string[]) => void;
}

/**
 * Unmerged / conflicted files split out at the very top of the Commit Panel so
 * rebase, merge, and cherry-pick conflicts are immediately visible and actionable.
 */
export function ConflictsPartition({ onStageFiles, ...props }: Props) {
  return (
    <PartitionSection
      {...props}
      title={l10n.t('Merge Conflicts')}
      hint={l10n.t('Files with merge or rebase conflicts. Resolve them and mark as resolved before continuing.')}
      collapseKey={CONFLICTS_SECTION_COLLAPSE_KEY}
      collapseScope="conflicts:"
      hideSelection
      dimmed={false}
      accentColor={CONFLICT_ACCENT_COLOR}
      onStageFile={onStageFiles ? file => onStageFiles(file.repoId, [file.path]) : undefined}
      renderCustomSectionActions={onStageFiles ? (allGroups, hovered) => (
        <InlineIconBtn
          icon="check-all"
          title={l10n.t('Mark All as Resolved')}
          visible={hovered}
          onClick={e => {
            e.stopPropagation();
            for (const g of allGroups) {
              if (g.files.length > 0) onStageFiles(g.repoId, g.files.map(f => f.path));
            }
          }}
        />
      ) : undefined}
      renderCustomRepoActions={onStageFiles ? (group, hovered) => (
        <InlineIconBtn
          icon="check-all"
          title={l10n.t('Mark All as Resolved')}
          visible={hovered}
          onClick={e => { e.stopPropagation(); onStageFiles(group.repoId, group.files.map(f => f.path)); }}
        />
      ) : undefined}
      renderVscodeFileActions={(repoId, file, hovered) => (
        <>
          <InlineIconBtn icon="git-merge" title={l10n.t('Resolve Conflicts')} visible={hovered} onClick={e => { e.stopPropagation(); props.onResolveMerge(file); }} />
          <InlineIconBtn icon="go-to-file" title={l10n.t('Open file')} visible={hovered} onClick={e => { e.stopPropagation(); props.onOpenFile(file); }} />
          {onStageFiles && (
            <InlineIconBtn icon="check" title={l10n.t('Mark as Resolved')} visible={hovered} onClick={e => { e.stopPropagation(); onStageFiles(repoId, [file.path]); }} />
          )}
        </>
      )}
      renderVscodeDirActions={onStageFiles ? (repoId, dirFiles, hovered) => (
        <InlineIconBtn
          icon="check-all"
          title={l10n.t('Mark folder as Resolved')}
          visible={hovered}
          onClick={e => { e.stopPropagation(); onStageFiles(repoId, dirFiles.map(f => f.path)); }}
        />
      ) : undefined}
    />
  );
}
