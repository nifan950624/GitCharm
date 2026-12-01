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

export function decodeFileContent(data: { encoding?: string; content?: string } | undefined): string {
  const content = data?.content;
  if (!content) return '';
  if (data?.encoding === 'base64') return Buffer.from(content.replace(/\s/g, ''), 'base64').toString('utf8');
  return content;
}
