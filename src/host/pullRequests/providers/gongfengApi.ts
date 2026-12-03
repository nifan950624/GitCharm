import { httpJson, HttpJsonError } from '../httpJson';

/** Page size for list calls. Gongfeng caps `per_page` at 100. */
export const GONGFENG_PAGE_SIZE = 30;

export interface GongfengUser {
  id: number;
  username?: string;
  name?: string;
  avatar_url?: string | null;
}

/**
 * Gongfeng (工蜂) Open API, `/api/v3`. Authenticate with a private token
 * (`PRIVATE-TOKEN`), created at `https://<host>/profile/account`.
 * `iid` is the number in the web URL; `id` is the global id other routes take.
 */
export class GongfengClient {
  private cachedUser: GongfengUser | undefined;

  constructor(
    readonly host: string,
    private readonly getToken: () => Promise<string | undefined>,
  ) {}

  private api(path: string): string {
    return `https://${this.host}/api/v3${path}`;
  }

  async headers(): Promise<Record<string, string>> {
    const token = await this.getToken();
    const headers: Record<string, string> = {};
    if (token) headers['PRIVATE-TOKEN'] = token;
    return headers;
  }

  async hasCredentials(): Promise<boolean> {
    return (await this.getToken()) !== undefined;
  }

  /**
   * The account for an email, when Gongfeng has one. `/user/email` only returns the name and username;
   * the avatar is on `/users/:username`.
   */
  async userByEmail(email: string): Promise<GongfengUser | undefined> {
    const address = email.trim();
    if (!address) return undefined;
    try {
      const { data } = await this.get<{ username?: string }>(`/user/email?email=${encodeURIComponent(address)}`);
      const username = data?.username?.trim();
      if (!username) return undefined;
      const { data: user } = await this.get<GongfengUser>(`/users/${encodeURIComponent(username)}`);
      return user?.id ? user : undefined;
    } catch {
      return undefined;
    }
  }

  async currentUser(): Promise<GongfengUser | undefined> {
    if (this.cachedUser) return this.cachedUser;
    try {
      const { data } = await httpJson<GongfengUser>(this.api('/user'), { headers: await this.headers() });
      if (data?.id) this.cachedUser = data;
      return this.cachedUser;
    } catch {
      return undefined;
    }
  }

  async get<T>(path: string): Promise<{ data: T; headers: Headers }> {
    return httpJson<T>(this.api(path), { headers: await this.headers() });
  }

  /** POST/PUT the way the v3 docs describe parameters: a form body, not JSON. */
  async form<T>(method: 'POST' | 'PUT', path: string, fields: Record<string, string | undefined>): Promise<T> {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) body.set(key, value);
    }
    const { data } = await httpJson<T>(this.api(path), {
      method,
      headers: { ...(await this.headers()), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    return data;
  }
}

export function projectId(owner: string, repo: string): string {
  return encodeURIComponent(`${owner}/${repo}`);
}

export function projectWebBase(host: string, owner: string, repo: string): string {
  return `https://${host}/${owner}/${repo}`;
}

export function parseXTotal(headers: Headers): number | undefined {
  const raw = headers.get('x-total');
  if (!raw) return undefined;
  const total = Number(raw);
  return Number.isFinite(total) ? total : undefined;
}

/**
 * Avatars come back as absolute URLs, host-relative paths, or `host/uploads/...` with no scheme.
 * Uploaded pictures are often `http://`; the same path answers over TLS, and the webview only loads https.
 */
export function absoluteAvatar(host: string, url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('https://')) return url;
  if (url.startsWith('http://')) return `https://${url.slice('http://'.length)}`;
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('/')) return `https://${host}${url}`;
  return `https://${url}`;
}

/** The picture Gongfeng serves for an account that never uploaded one. */
export function isPlaceholderAvatar(url: string): boolean {
  try {
    return /\/(?:default_user_avatar|no_user_avatar|no_avatar)[^/]*$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/**
 * Staff photo for a Gongfeng username. `r.hrc.woa.com` redirects to the sign-in page without a browser cookie,
 * so the panel cannot load it. This host returns the same photo as a JPEG with no login.
 * Unknown names answer with one shared GIF; the avatar check drops that.
 */
export function staffPhotoUrl(username: string | null | undefined): string | undefined {
  const name = username?.trim();
  if (!name || !/^[A-Za-z0-9._-]+$/.test(name)) return undefined;
  return `https://dayu.woa.com/avatars/${encodeURIComponent(name)}/profile.jpg`;
}

/** An uploaded Gongfeng picture when there is one, otherwise the staff photo for that username. */
export function avatarForUser(host: string, user: { username?: string | null; avatar_url?: string | null } | null | undefined): string | undefined {
  if (!user) return undefined;
  const uploaded = absoluteAvatar(host, user.avatar_url);
  if (uploaded && !isPlaceholderAvatar(uploaded)) return uploaded;
  return staffPhotoUrl(user.username);
}

export function asArray<T>(data: unknown): T[] {
  return Array.isArray(data) ? data as T[] : [];
}

export function isNotFound(err: unknown): boolean {
  return err instanceof HttpJsonError && err.status === 404;
}

/** Git's stand-in for the side of an add or delete that does not exist. Gongfeng puts it in `old_path` / `new_path`. */
const DEV_NULL = '/dev/null';

function realPath(path: string | null | undefined): string | undefined {
  if (!path || path === DEV_NULL) return undefined;
  return path;
}

export interface GongfengChangePaths {
  path: string;
  oldPath?: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
}

/**
 * Path and status for one entry from a merge request changes list or a commit diff.
 * A deletion's `new_path` is `/dev/null`; the file that was removed is `old_path`.
 */
export function mapGongfengChange(file: {
  old_path?: string | null;
  new_path?: string | null;
  new_file?: boolean;
  renamed_file?: boolean;
  deleted_file?: boolean;
}): GongfengChangePaths {
  const oldPath = realPath(file.old_path);
  const newPath = realPath(file.new_path);
  const added = !!file.new_file || file.old_path === DEV_NULL;
  const deleted = !!file.deleted_file || file.new_path === DEV_NULL;
  const renamed = !!file.renamed_file || (!added && !deleted && !!oldPath && !!newPath && oldPath !== newPath);
  const status = added ? 'added' : deleted ? 'deleted' : renamed ? 'renamed' : 'modified';
  const mapped: GongfengChangePaths = {
    path: (status === 'deleted' ? oldPath : newPath) ?? newPath ?? oldPath ?? '',
    status,
  };
  if (renamed && oldPath) mapped.oldPath = oldPath;
  return mapped;
}

export function decodeFileContent(data: { encoding?: string; content?: string } | undefined): string {
  const content = data?.content;
  if (!content) return '';
  if (data?.encoding?.toLowerCase() === 'base64') return Buffer.from(content.replace(/\s/g, ''), 'base64').toString('utf8');
  return content;
}

interface UnifiedHunk {
  oldStart: number;
  newStart: number;
  lines: string[];
}

function parseUnifiedHunks(patch: string): UnifiedHunk[] {
  const hunks: UnifiedHunk[] = [];
  let current: UnifiedHunk | undefined;
  for (const raw of patch.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    const header = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (header) {
      if (current) hunks.push(current);
      current = { oldStart: parseInt(header[1], 10), newStart: parseInt(header[2], 10), lines: [] };
      continue;
    }
    if (current && (line.startsWith(' ') || line.startsWith('+') || line.startsWith('-'))) current.lines.push(line);
  }
  if (current) hunks.push(current);
  return hunks;
}

function sideLines(hunk: UnifiedHunk, side: 'old' | 'new'): string[] {
  return hunk.lines
    .filter(line => (side === 'old' ? line.startsWith(' ') || line.startsWith('-') : line.startsWith(' ') || line.startsWith('+')))
    .map(line => line.slice(1));
}

function splitKeep(content: string): string[] {
  if (content === '') return [];
  const stripped = content.endsWith('\n') ? content.slice(0, -1) : content;
  return stripped.split('\n');
}

/** A new-file hunk (`@@ -0,0`) has no old lines, so only an empty blob can be that side. */
function hunksMatch(content: string, hunks: UnifiedHunk[], side: 'old' | 'new'): boolean {
  const lines = splitKeep(content);
  for (const hunk of hunks) {
    const expected = sideLines(hunk, side);
    const startNo = side === 'old' ? hunk.oldStart : hunk.newStart;
    if (expected.length === 0) {
      if (startNo <= 0 && content !== '') return false;
      continue;
    }
    const start = Math.max(startNo, 1) - 1;
    for (let i = 0; i < expected.length; i++) {
      if (lines[start + i] !== expected[i]) return false;
    }
  }
  return hunks.length > 0;
}

function applyUnifiedHunks(base: string, hunks: UnifiedHunk[], direction: 'forward' | 'reverse', trailingNewline: boolean): string {
  const lines = splitKeep(base);
  const output: string[] = [];
  let index = 0;
  for (const hunk of hunks) {
    const startNo = direction === 'forward' ? hunk.oldStart : hunk.newStart;
    const at = startNo <= 0 ? 0 : startNo - 1;
    while (index < at && index < lines.length) {
      output.push(lines[index]);
      index++;
    }
    for (const line of hunk.lines) {
      const added = line.startsWith('+');
      const removed = line.startsWith('-');
      const emit = direction === 'forward' ? !removed : !added;
      const consume = direction === 'forward' ? !added : !removed;
      if (emit) output.push(line.slice(1));
      if (consume) index++;
    }
  }
  while (index < lines.length) {
    output.push(lines[index]);
    index++;
  }
  if (output.length === 0) return '';
  const text = output.join('\n');
  return trailingNewline ? `${text}\n` : text;
}

function hunkSides(hunks: UnifiedHunk[]): { beforeContent: string; afterContent: string } {
  const before: string[] = [];
  const after: string[] = [];
  for (const hunk of hunks) {
    if (before.length > 0) before.push('');
    if (after.length > 0) after.push('');
    before.push(...sideLines(hunk, 'old'));
    after.push(...sideLines(hunk, 'new'));
  }
  return { beforeContent: before.join('\n'), afterContent: after.join('\n') };
}

/**
 * Turn a unified diff into before/after text.
 * When `base` is the old blob, the result is the whole file with the patch applied.
 * When `base` is already the new blob (both refs resolved to the same commit), the patch is reversed.
 * When `base` matches neither side, only the hunks are returned, so an empty blob read still shows the change.
 */
export function materializeUnifiedDiff(patch: string, base: string): { beforeContent: string; afterContent: string } | undefined {
  if (!patch.trim()) return undefined;
  const hunks = parseUnifiedHunks(patch);
  if (hunks.length === 0) return undefined;
  const trailingNewline = base === '' ? !/\\ No newline at end of file/.test(patch) : base.endsWith('\n');
  const oldHit = hunksMatch(base, hunks, 'old');
  const newHit = hunksMatch(base, hunks, 'new');
  if (newHit && !oldHit) {
    const beforeContent = applyUnifiedHunks(base, hunks, 'reverse', trailingNewline);
    if (beforeContent !== base) return { beforeContent, afterContent: base };
  } else if (oldHit && !newHit) {
    const afterContent = applyUnifiedHunks(base, hunks, 'forward', trailingNewline);
    if (afterContent !== base) return { beforeContent: base, afterContent };
  } else if (oldHit && newHit) {
    const beforeContent = applyUnifiedHunks(base, hunks, 'reverse', trailingNewline);
    if (beforeContent !== base && hunksMatch(beforeContent, hunks, 'old')) return { beforeContent, afterContent: base };
    const afterContent = applyUnifiedHunks(base, hunks, 'forward', trailingNewline);
    if (afterContent !== base && hunksMatch(afterContent, hunks, 'new')) return { beforeContent: base, afterContent };
  }
  const sides = hunkSides(hunks);
  if (sides.beforeContent === sides.afterContent) return undefined;
  return sides;
}
