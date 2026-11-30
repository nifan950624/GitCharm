import * as vscode from 'vscode';
import type {
  ActionResult, PostCommentResult, PullRequestComment, PullRequestEvent, PullRequestLabel, PullRequestUser, UnsupportedResult,
} from '../../pullRequests/types';
import { formatApiError } from '../../pullRequests/formatApiError';
import { HttpJsonError } from '../../pullRequests/httpJson';
import {
  GONGFENG_PAGE_SIZE, GongfengClient, GongfengUser, absoluteAvatar, asArray, isNotFound, parseXTotal, projectId, projectWebBase,
} from '../../pullRequests/providers/gongfengApi';
import { parseClosingReferences } from '../closingReferences';
import type {
  CreateIssueInput, CreateIssueResult, IssueCapabilities, IssueComment, IssueDetail, IssueProvider, IssueSummary,
  LinkedIssue, LinkedPullRequest, ListIssuesOptions, ListIssuesResult,
} from '../types';
import { IssueTrackerDisabledError } from '../types';

const CAPABILITIES: IssueCapabilities = {
  canManageAssignees: false,
  singleAssignee: false,
  canManageLabels: false,
  canFilterMentions: false,
  canFilterAssignee: true,
};

interface RawIssue {
  id: number;
  iid: number;
  title: string;
  description?: string | null;
  state: string;
  author?: GongfengUser | null;
  assignee?: GongfengUser | null;
  assignees?: GongfengUser[] | null;
  labels?: unknown;
  created_at: string;
  updated_at: string;
}

interface RawNote {
  id: number;
  body: string;
  author?: GongfengUser | null;
  created_at: string;
  system?: boolean;
}

function unsupported(): UnsupportedResult {
  return { ok: false, unsupported: true, error: vscode.l10n.t('Unsupported or undetected provider for this repo') };
}

function mapLabels(raw: unknown): PullRequestLabel[] {
  if (!Array.isArray(raw)) return [];
  const labels: PullRequestLabel[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item) labels.push({ id: item, name: item, color: '808080' });
    else if (item && typeof item === 'object' && 'name' in item && typeof (item as { name: unknown }).name === 'string') {
      const name = (item as { name: string }).name;
      labels.push({ id: name, name, color: '808080' });
    }
  }
  return labels;
}

function mapUser(host: string, user: GongfengUser | null | undefined): PullRequestUser | undefined {
  if (!user?.id) return undefined;
  return {
    id: String(user.id),
    username: user.username || user.name || String(user.id),
    avatarUrl: absoluteAvatar(host, user.avatar_url),
  };
}

function mapUsers(host: string, users: Array<GongfengUser | null | undefined> | null | undefined): PullRequestUser[] {
  const out: PullRequestUser[] = [];
  const seen = new Set<string>();
  for (const user of users ?? []) {
    const mapped = mapUser(host, user);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    out.push(mapped);
  }
  return out;
}

export class GongfengIssueProvider implements IssueProvider {
  readonly kind = 'gongfeng' as const;
  private readonly client: GongfengClient;

  constructor(host: string, getToken: () => Promise<string | undefined>) {
    this.client = new GongfengClient(host, getToken);
  }

  getCapabilities(): IssueCapabilities {
    return CAPABILITIES;
  }

  async hasCredentials(): Promise<boolean> {
    return this.client.hasCredentials();
  }

  async getCurrentUsername(): Promise<string | undefined> {
    const user = await this.client.currentUser();
    return user?.username || user?.name;
  }

  private mapIssue(owner: string, repo: string, issue: RawIssue): IssueSummary {
    const author = mapUser(this.client.host, issue.author);
    return {
      id: String(issue.id),
      number: issue.iid,
      title: issue.title,
      url: `${projectWebBase(this.client.host, owner, repo)}/-/issues/${issue.iid}`,
      state: issue.state === 'closed' ? 'closed' : 'open',
      authorName: author?.username ?? 'unknown',
      authorAvatarUrl: author?.avatarUrl,
      createdAt: issue.created_at,
      updatedAt: issue.updated_at,
      assignees: mapUsers(this.client.host, [...(issue.assignees ?? []), issue.assignee]),
      labels: mapLabels(issue.labels),
    };
  }

  private async getRaw(owner: string, repo: string, iid: number): Promise<RawIssue> {
    const { data } = await this.client.get<RawIssue>(`/projects/${projectId(owner, repo)}/issues/iid/${iid}`);
    return data;
  }

  async listIssues(owner: string, repo: string, options: ListIssuesOptions): Promise<ListIssuesResult> {
    const page = Number(options.cursor ?? '1') || 1;
    const numberMatch = options.search?.trim().match(/^#?(\d+)$/);
    const params = new URLSearchParams({
      per_page: String(GONGFENG_PAGE_SIZE),
      page: String(page),
      order_by: 'updated_at',
      sort: 'desc',
    });
    if (options.states.length === 1) params.set('state', options.states[0] === 'open' ? 'opened' : 'closed');
    if (numberMatch) params.set('iid', numberMatch[1]);
    else if (options.search?.trim()) params.set('search', options.search.trim());

    let data: unknown;
    let headers: Headers;
    try {
      const result = await this.client.get<RawIssue[]>(`/projects/${projectId(owner, repo)}/issues?${params}`);
      data = result.data;
      headers = result.headers;
    } catch (err) {
      if (err instanceof HttpJsonError && (err.status === 404 || err.status === 403)) await this.throwIfTrackerDisabled(owner, repo);
      throw err;
    }

    const username = (options.author === 'mine' || options.assignedToMe) ? await this.getCurrentUsername() : undefined;
    let items = asArray<RawIssue>(data).map(issue => this.mapIssue(owner, repo, issue));
    if (options.states.length > 0) items = items.filter(issue => options.states.includes(issue.state));
    const beforeMine = items.length;
    if (username && options.author === 'mine') items = items.filter(issue => issue.authorName === username);
    if (username && options.assignedToMe) items = items.filter(issue => (issue.assignees ?? []).some(user => user.username === username));
    const clientFiltered = items.length !== asArray<RawIssue>(data).length || beforeMine !== items.length;
    const raw = asArray<RawIssue>(data);
    return {
      items,
      nextCursor: raw.length === GONGFENG_PAGE_SIZE ? String(page + 1) : undefined,
      totalCount: clientFiltered ? undefined : parseXTotal(headers),
    };
  }

  private async throwIfTrackerDisabled(owner: string, repo: string): Promise<void> {
    try {
      const { data } = await this.client.get<{ issues_enabled?: boolean; issues_access_level?: string }>(`/projects/${projectId(owner, repo)}`);
      if (data.issues_enabled === false || data.issues_access_level === 'disabled') throw new IssueTrackerDisabledError();
    } catch (err) {
      if (err instanceof IssueTrackerDisabledError) throw err;
    }
  }

  async getIssueDetail(owner: string, repo: string, number: number): Promise<IssueDetail> {
    const issue = await this.getRaw(owner, repo, number);
    const summary = this.mapIssue(owner, repo, issue);
    return {
      ...summary,
      description: issue.description ?? '',
      capabilities: CAPABILITIES,
      canWrite: false,
      assignees: summary.assignees ?? [],
      labels: summary.labels ?? [],
    };
  }

  async createIssue(owner: string, repo: string, input: CreateIssueInput): Promise<CreateIssueResult> {
    try {
      const issue = await this.client.form<RawIssue>('POST', `/projects/${projectId(owner, repo)}/issues`, {
        title: input.title,
        description: input.description,
        assignee_ids: input.assigneeIds && input.assigneeIds.length > 0 ? input.assigneeIds.join(',') : undefined,
        labels: input.labelIds && input.labelIds.length > 0 ? input.labelIds.join(',') : undefined,
      });
      return { ok: true, issue: this.mapIssue(owner, repo, issue) };
    } catch (err) {
      return { ok: false, error: formatApiError(err) };
    }
  }

  async updateIssue(): Promise<ActionResult> { return unsupported(); }
  async closeIssue(): Promise<ActionResult> { return unsupported(); }
  async reopenIssue(): Promise<ActionResult> { return unsupported(); }
  async updateAssignees(): Promise<ActionResult> { return unsupported(); }
  async updateLabels(): Promise<ActionResult> { return unsupported(); }

  private mapNote(note: RawNote): IssueComment {
    const author = mapUser(this.client.host, note.author);
    return {
      id: String(note.id),
      authorName: author?.username ?? 'unknown',
      authorAvatarUrl: author?.avatarUrl,
      body: note.body ?? '',
      createdAt: note.created_at,
      canEdit: false,
      canDelete: false,
      canHide: false,
    };
  }

  private async notes(path: string): Promise<RawNote[]> {
    const notes: RawNote[] = [];
    for (let page = 1; page <= 20; page++) {
      let batch: RawNote[];
      try {
        const { data } = await this.client.get<RawNote[]>(`${path}?per_page=100&page=${page}`);
        batch = asArray<RawNote>(data);
      } catch (err) {
        if (isNotFound(err) && notes.length > 0) break;
        throw err;
      }
      notes.push(...batch);
      if (batch.length < 100) break;
    }
    return notes.filter(note => !note.system);
  }

  async listComments(owner: string, repo: string, number: number): Promise<PullRequestComment[]> {
    const issue = await this.getRaw(owner, repo, number);
    const base = `/projects/${projectId(owner, repo)}`;
    try {
      const notes = await this.notes(`${base}/issues/${issue.id}/notes`);
      return notes.map(note => this.mapNote(note));
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
    try {
      const notes = await this.notes(`${base}/issues/iid/${number}/notes`);
      return notes.map(note => this.mapNote(note));
    } catch (err) {
      if (isNotFound(err)) return [];
      throw err;
    }
  }

  async postComment(owner: string, repo: string, number: number, body: string): Promise<PostCommentResult> {
    try {
      const issue = await this.getRaw(owner, repo, number);
      const note = await this.client.form<RawNote>('POST', `/projects/${projectId(owner, repo)}/issues/${issue.id}/notes`, { body });
      return { ok: true, comment: this.mapNote(note) };
    } catch (err) {
      return { ok: false, error: formatApiError(err) };
    }
  }

  async updateComment(): Promise<PostCommentResult> { return { ok: false, error: unsupported().error }; }
  async deleteComment(): Promise<ActionResult> { return unsupported(); }

  async listEvents(): Promise<PullRequestEvent[]> {
    return [];
  }

  async listLinkedPullRequests(): Promise<LinkedPullRequest[]> {
    return [];
  }

  async listIssuesClosedByPullRequest(owner: string, repo: string, _prNumber: number, prDescription: string): Promise<LinkedIssue[]> {
    const numbers = parseClosingReferences(prDescription);
    const issues = await Promise.all(numbers.map(async number => {
      try {
        return this.mapIssue(owner, repo, await this.getRaw(owner, repo, number));
      } catch {
        return undefined;
      }
    }));
    return issues.flatMap(issue => issue ? [{
      number: issue.number,
      title: issue.title,
      url: issue.url,
      state: issue.state,
      repoFullName: `${owner}/${repo}`,
      sameRepo: true,
    }] : []);
  }
}
