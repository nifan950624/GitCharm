import React from 'react';
import * as l10n from '@vscode/l10n';
import { InlineIconBtn } from '../../shared/InlineIconBtn';
import {
  PartitionSection,
  type PartitionGroup,
  type PartitionTreeProps,
} from './PartitionSection';

export type ExcludedGroup = PartitionGroup;
export const EXCLUDED_SECTION_COLLAPSE_KEY = 'excluded-section';

interface Props extends PartitionTreeProps {
  groups: ExcludedGroup[];
  showRepoName: boolean;
  /** VS Code view has no file checkboxes and smaller section indentation; match its tree. */
  layout?: 'checkbox' | 'vscode';
  /** Base left padding for FileTree rows in checkbox layout. */
  fileBasePad?: number;
  topBorder?: boolean;
  /** Used in VS Code layout so secondary files/folders/repos can still be staged explicitly. */
  onStageFiles?: (repoId: string, paths: string[]) => void;
}

/**
 * Changed files matching VS Code's `files.exclude` / `search.exclude`. Kept apart so
 * primary actions skip them while this section's own checkbox, hover actions, and context menu
 * let the user select, stage, shelve, or roll them back in one click.
 */
export function ExcludedPartition({ onStageFiles, ...props }: Props) {
  return (
    <PartitionSection
      {...props}
      title={l10n.t('Secondary changes')}
      hint={l10n.t('Changed files matching VS Code files.exclude or search.exclude. Kept apart and unchecked by default so they stay out of primary changes.')}
      collapseKey={EXCLUDED_SECTION_COLLAPSE_KEY}
      collapseScope="excluded:"
      selectableHeader
      dimmed={false}
      enableGroupActions
      allowStageActions={props.layout === 'vscode' && !!onStageFiles}
      selectAllTitle={l10n.t('Select all secondary changes')}
      renderVscodeFileActions={(repoId, file, hovered) => file.status === 'submodule' ? null : (
        <>
          {file.status === 'conflicted' && (
            <InlineIconBtn icon="git-merge" title={l10n.t('Resolve Conflicts')} visible={hovered} onClick={e => { e.stopPropagation(); props.onResolveMerge(file); }} />
          )}
          <InlineIconBtn icon="go-to-file" title={l10n.t('Open file')} visible={hovered} onClick={e => { e.stopPropagation(); props.onOpenFile(file); }} />
          <InlineIconBtn icon="discard" title={l10n.t('Rollback')} visible={hovered} onClick={e => { e.stopPropagation(); props.onRollback([file]); }} />
          {onStageFiles && (
            <InlineIconBtn icon="add" title={l10n.t('Stage')} visible={hovered} onClick={e => { e.stopPropagation(); onStageFiles(repoId, [file.path]); }} />
          )}
        </>
      )}
      renderVscodeDirActions={(repoId, dirFiles, hovered) => (
        <>
          <InlineIconBtn icon="discard" title={l10n.t('Rollback folder')} visible={hovered} onClick={e => { e.stopPropagation(); props.onRollback(dirFiles); }} />
          {onStageFiles && (
            <InlineIconBtn icon="add" title={l10n.t('Stage folder')} visible={hovered} onClick={e => { e.stopPropagation(); onStageFiles(repoId, dirFiles.map(f => f.path)); }} />
          )}
        </>
      )}
    />
  );
}
