import React from 'react';
import type { PullRequestUser } from '../../../host/types/messages';
import { Codicon } from '../../shared/Codicon';
import * as l10n from '@vscode/l10n';
import { Avatar } from '../../shared/Avatar';

interface PeopleFieldProps {
  people: PullRequestUser[];
}

function PersonChip({ person }: { person: PullRequestUser }) {
  return (
    <span style={css.chip} title={person.username}>
      <Avatar name={person.username} url={person.avatarUrl} size={22} />
      {person.username}
    </span>
  );
}

export function PeopleField({ people }: PeopleFieldProps) {
  return (
    <div style={css.chipsRow}>
      {people.length === 0
        ? <span style={css.emptyText}>{l10n.t('No one')}</span>
        : people.map(p => <PersonChip key={p.id} person={p} />)
      }
    </div>
  );
}

export function EditFieldButton({ title, updating, onPick }: { title: string; updating: boolean; onPick: () => void }) {
  return (
    <button className="icon-btn" style={css.editIconBtn} onClick={onPick} title={title} disabled={updating}>
      <Codicon name="edit" style={{ fontSize: '12px' }} />
    </button>
  );
}

const css = {
  editIconBtn: {
    background: 'transparent', border: 'none', color: 'inherit', opacity: 0.6, cursor: 'pointer',
    display: 'flex', alignItems: 'center', padding: '2px',
  } as React.CSSProperties,
  chipsRow: { display: 'flex', flexWrap: 'wrap' as const, gap: '8px', alignItems: 'center' } as React.CSSProperties,
  emptyText: { fontSize: '13px', opacity: 0.5, fontStyle: 'italic' as const },
  chip: {
    display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '4px 12px 4px 4px', borderRadius: '999px',
    fontSize: '13px', background: 'color-mix(in srgb, var(--vscode-foreground) 8%, transparent)',
  } as React.CSSProperties,
};
