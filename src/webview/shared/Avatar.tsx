import React, { useEffect, useState } from 'react';
import { Codicon } from './Codicon';
import { avatarsEnabled, avatarColor, initials, initialsFontSize, resolveAuthorAvatar, useForgeAvatarUrl } from './avatars';
import * as l10n from '@vscode/l10n';

export interface AvatarProps {
  /** Shown as initials when no picture can be loaded, and as the image alt text. */
  name: string;
  /** A picture a forge already handed out (a PR author, reviewer, commenter, mention). */
  url?: string;
  /** A commit author's address. Used when `url` is absent or cannot be shown. */
  email?: string;
  size?: number;
  /** The repository the commit is in: the host asks its forge for the author first. */
  repoId?: string;
  /** The commit, when it's on the forge (pushed) — some forges match authors by commit. */
  sha?: string;
  /** The current user, drawn as the person badge instead of a picture. */
  isYou?: boolean;
  title?: string;
}

/**
 * Every avatar in the webviews. A forge URL is preferred; an email is resolved when there is no URL or the
 * URL cannot be shown. Initials fill the circle until a picture arrives, and again when none can.
 */
export function Avatar({ name, url, email, size = 20, repoId, sha, isYou = false, title }: AvatarProps) {
  const forge = useForgeAvatarUrl(url);
  const [forgeFailed, setForgeFailed] = useState(false);
  const address = email?.trim() ? email : undefined;
  const [emailUrl, setEmailUrl] = useState<string | null | 'loading'>(address && avatarsEnabled ? 'loading' : null);
  const [emailFailed, setEmailFailed] = useState(false);

  useEffect(() => { setForgeFailed(false); }, [url]);

  useEffect(() => {
    if (!address || !avatarsEnabled) {
      setEmailUrl(null);
      return;
    }
    setEmailUrl('loading');
    setEmailFailed(false);
    let cancelled = false;
    resolveAuthorAvatar(address, repoId, sha).then(resolved => {
      if (!cancelled) setEmailUrl(resolved);
    });
    return () => { cancelled = true; };
  }, [address, repoId, sha]);

  const circle: React.CSSProperties = {
    width: size,
    height: size,
    minWidth: size,
    minHeight: size,
    borderRadius: '50%',
    flexShrink: 0,
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: initialsFontSize(size),
    fontWeight: 600,
    lineHeight: 1,
    userSelect: 'none',
    border: '1px solid rgba(128,128,128,0.35)',
    boxSizing: 'border-box',
  };

  if (isYou) {
    return (
      <div
        style={{ ...circle, background: 'var(--vscode-badge-background)', color: 'var(--vscode-badge-foreground)' }}
        title={title ?? l10n.t({ message: 'You', comment: ['Tooltip on the avatar of the current user'] })}
      >
        <Codicon name="person" style={{ fontSize: size * 0.6, lineHeight: 1 }} />
      </div>
    );
  }

  const forgePicture = forge.src && !forgeFailed ? forge.src : null;
  // While a forge URL is still being checked, keep the initials. Showing an email picture first, then swapping, flashes.
  const emailPicture = !forge.pending && !emailFailed && emailUrl && emailUrl !== 'loading' ? emailUrl : null;
  const picture = forgePicture ?? emailPicture;
  const waiting = !picture && (forge.pending || emailUrl === 'loading');
  const tip = title ?? (address ? `${name} <${address}>` : name);

  if (!picture) {
    return (
      <div style={{ ...circle, background: avatarColor(name), color: '#fff', opacity: waiting ? 0.4 : 1 }} title={tip}>
        {initials(name)}
      </div>
    );
  }

  return (
    <img
      src={picture}
      alt={name}
      title={tip}
      width={size}
      height={size}
      style={{ ...circle, objectFit: 'cover' }}
      onError={() => { if (picture === forge.src) setForgeFailed(true); else setEmailFailed(true); }}
    />
  );
}
