import React from 'react';
import * as l10n from '@vscode/l10n';
import { InlineIconBtn } from '../../shared/InlineIconBtn';
import {
  PartitionHeader,
  PartitionSection,
  dimmedPartitionStyle,
  type PartitionGroup,
  type PartitionTreeProps,
} from './PartitionSection';

export { PartitionHeader, dimmedPartitionStyle as previousCommitStyle };
export type AmendGroup = PartitionGroup;

interface Props extends PartitionTreeProps {
  groups: AmendGroup[];
  showRepoName: boolean;
  /** VS Code view has no file checkboxes and smaller section indentation; match its tree. */
  layout?: 'checkbox' | 'vscode';
  /** Base left padding for FileTree rows in checkbox layout. */
  fileBasePad?: number;
  topBorder?: boolean;
}

/**
 * Files already in the commit being amended. Shown apart from the working tree so
 * choosing what to include only happens in the current-changes list.
 */
export function AmendPartition(props: Props) {
  return (
    <PartitionSection
      {...props}
      title={l10n.t('Previous commit')}
      hint={l10n.t('Files already in the commit you are amending. They stay in it, and are not part of the selection above.')}
      collapseKey="amend-section"
      collapseScope="amend:"
      hideSelection
      renderVscodeFileActions={(_repoId, file, hovered) => file.status === 'submodule' ? null : (
        <>
          {file.status === 'conflicted' && (
            <InlineIconBtn icon="git-merge" title={l10n.t('Resolve Conflicts')} visible={hovered} onClick={e => { e.stopPropagation(); props.onResolveMerge(file); }} />
          )}
          <InlineIconBtn icon="go-to-file" title={l10n.t('Open file')} visible={hovered} onClick={e => { e.stopPropagation(); props.onOpenFile(file); }} />
        </>
      )}
    />
  );
}
