import * as vscode from 'vscode';
import type {
  ActionResult, ChangedFile, CiCheck, CreatePullRequestInput, CreatePullRequestResult, FileDiffContent, FileDiffRefs,
  ListPullRequestsOptions, ListPullRequestsResult, MergeStrategy, PostCommentResult, PullRequestCapabilities, PullRequestChecksSummary,
  PullRequestComment, PullRequestCommit, PullRequestDetail, PullRequestEvent, PullRequestLabel, PullRequestProvider,
  PullRequestStateFilter, PullRequestSummary, PullRequestUser, SubmitReviewInput, UnsupportedResult,
} from '../types';
import { HttpJsonError } from '../httpJson';
import { formatApiError } from '../formatApiError';
import {
  GONGFENG_PAGE_SIZE, GongfengClient, GongfengUser, asArray, avatarForUser, decodeFileContent, isNotFound, materializeUnifiedDiff, parseXTotal, projectId, projectWebBase,
} from './gongfengApi';

const CAPABILITIES: PullRequestCapabilities = {
  canMerge: false,
  mergeStrategies: [],
  canClose: false,
  canReopen: false,
  hasMergeableState: true,
  canApprove: false,
  canRequestChanges: false,
  canCommentReview: false,
  hasUnifiedDiffText: false,
  canManageReviewers: false,
  canManageAssignees: false,
  canManageLabels: false,
  canFilterAssignee: true,
  canFilterReviewRequested: true,
  canFilterMentions: false,
};

interface RawMr {
  id: number;
  iid: number;
  title: string;
  description?: string | null;
  state: string;
  work_in_progress?: boolean;
  source_branch: string;
  target_branch: string;
  source_project_id?: number;
  target_project_id?: number;
  author?: GongfengUser | null;
  assignee?: GongfengUser | null;
  assignees?: GongfengUser[] | null;
  reviewers?: GongfengUser[] | null;
  necessary_reviewers?: GongfengUser[] | null;
  suggestion_reviewers?: GongfengUser[] | null;
  labels?: unknown;
  created_at: string;
  updated_at: string;
  has_conflicts?: boolean;
}

interface RawFile {
  old_path: string;
  new_path: string;
  new_file?: boolean;
  renamed_file?: boolean;
  deleted_file?: boolean;
  additions?: number;
  deletions?: number;
  /** Unified diff from the changes API. Absent when the file is collapsed or too large. */
  diff?: string;
}

interface RawNote {
  id: number;
  body: string;
  author?: GongfengUser | null;
  created_at: string;
  system?: boolean;
}

interface RawCommit {
  id: string;
  short_id: string;
  message?: string | null;
  title?: string | null;
  author_name?: string;
  created_at?: string;
  authored_date?: string;
  parent_ids?: string[];
}

function unsupported(): UnsupportedResult {
  return { ok: false, unsupported: true, error: vscode.l10n.t('Unsupported or undetected provider for this repo') };
}

function mapState(mr: RawMr): PullRequestSummary['state'] {
  if (mr.state === 'merged') return 'merged';
  if (mr.state === 'closed' || mr.state === 'locked') return 'closed';
  if (mr.work_in_progress || /^(?:\[?WIP\]?|Draft):/i.test(mr.title.trim())) return 'draft';
  return 'open';
}

function mapLabels(raw: unknown): PullRequestLabel[] {
  if (!Array.isArray(raw)) return [];
  const labels: PullRequestLabel[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item) {
      labels.push({ id: item, name: item, color: '808080' });
    } else if (item && typeof item === 'object' && 'name' in item && typeof (item as { name: unknown }).name === 'string') {
      const name = (item as { name: string }).name;
      const color = typeof (item as { color?: unknown }).color === 'string'
        ? (item as { color: string }).color.replace(/^#/, '')
        : '808080';
      labels.push({ id: name, name, color: color || '808080' });
    }
  }
  return labels;
}

function mapUser(host: string, user: GongfengUser | null | undefined): PullRequestUser | undefined {
  if (!user?.id) return undefined;
  return {
    id: String(user.id),
    username: user.username || user.name || String(user.id),
    avatarUrl: avatarForUser(host, user),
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

function mapFile(file: RawFile): ChangedFile {
  const added = !!file.new_file || file.old_path === '/dev/null';
  const deleted = !!file.deleted_file;
  const renamed = !!file.renamed_file || (!added && !deleted && !!file.old_path && file.old_path !== file.new_path);
  return {
    path: file.new_path,
    oldPath: renamed ? file.old_path : undefined,
    status: added ? 'added' : deleted ? 'deleted' : renamed ? 'renamed' : 'modified',
    additions: file.additions,
    deletions: file.deletions,
  };
}

export class GongfengProvider implements PullRequestProvider {
  readonly kind = 'gongfeng' as const;
  private readonly client: GongfengClient;
  /** iid → global id, so changes/comments/commits don't re-fetch the merge request. */
  private readonly globalIds = new Map<string, number>();
  /** `${kind}:${owner}/${repo}#${id}` once that list's patches have been stored. */
  private readonly patchLists = new Set<string>();
  /** List key plus path. Empty string means the file was listed with no patch. */
  private readonly patches = new Map<string, string>();

  constructor(host: string, getToken: () => Promise<string | undefined>) {
    this.client = new GongfengClient(host, getToken);
  }

  private idKey(owner: string, repo: string, iid: number): string {
    return `${owner}/${repo}#${iid}`;
  }

  private remember(owner: string, repo: string, mr: RawMr): void {
    this.globalIds.set(this.idKey(owner, repo, mr.iid), mr.id);
  }

  private mapMr(owner: string, repo: string, mr: RawMr, sourceRepoFullName?: string): PullRequestSummary {
    const fork = mr.source_project_id !== undefined && mr.target_project_id !== undefined && mr.source_project_id !== mr.target_project_id;
    const author = mapUser(this.client.host, mr.author);
    return {
      id: String(mr.id),
      number: mr.iid,
      title: mr.title,
      url: `${projectWebBase(this.client.host, owner, repo)}/-/merge_requests/${mr.iid}`,
      state: mapState(mr),
      sourceBranch: mr.source_branch,
      targetBranch: mr.target_branch,
      sourceRepoFullName: fork ? sourceRepoFullName : undefined,
      targetRepoFullName: `${owner}/${repo}`,
      authorName: author?.username ?? 'unknown',
      authorAvatarUrl: author?.avatarUrl,
      createdAt: mr.created_at,
      updatedAt: mr.updated_at,
      assignees: mapUsers(this.client.host, [...(mr.assignees ?? []), mr.assignee]),
      reviewers: mapUsers(this.client.host, [...(mr.necessary_reviewers ?? []), ...(mr.suggestion_reviewers ?? []), ...(mr.reviewers ?? [])]),
      labels: mapLabels(mr.labels),
    };
  }

  async hasCredentials(): Promise<boolean> {
    return this.client.hasCredentials();
  }

  async getCurrentUsername(): Promise<string | undefined> {
    const user = await this.client.currentUser();
    return user?.username || user?.name;
  }

  getCapabilities(): PullRequestCapabilities {
    return CAPABILITIES;
  }

  async getCommitAuthorAvatar(_owner: string, _repo: string, email: string): Promise<string | undefined> {
    return avatarForUser(this.client.host, await this.client.userByEmail(email));
  }

  /** Gongfeng does not publish `refs/merge-requests/<iid>/head`. The source branch is the head;
   * a fork's branch is fetched from that repo, since it is not on origin. */
  async getCheckoutSource(pr: PullRequestSummary): Promise<{ remote: string; refspec: string }> {
    const remote = pr.sourceRepoFullName ? `https://${this.client.host}/${pr.sourceRepoFullName}.git` : 'origin';
    return { remote, refspec: `refs/heads/${pr.sourceBranch}` };
  }

  private async userId(): Promise<string | undefined> {
    const user = await this.client.currentUser();
    return user?.id ? String(user.id) : undefined;
  }

  /** `state` is one value. Open merge requests are `opened` or `reopened`, so those are two calls. */
  private serverStates(states: PullRequestStateFilter[]): Array<string | undefined> {
    const set = new Set(states);
    const wantsOpen = set.has('open') || set.has('draft');
    const wantsClosed = set.has('closed');
    const wantsMerged = set.has('merged');
    if (wantsOpen && wantsClosed && wantsMerged) return [undefined];
    const out: string[] = [];
    if (wantsOpen) out.push('opened', 'reopened');
    if (wantsClosed) out.push('closed');
    if (wantsMerged) out.push('merged');
    return out.length > 0 ? out : [undefined];
  }

  private async fetchPage(owner: string, repo: string, query: Record<string, string>): Promise<{ items: RawMr[]; total?: number; full: boolean }> {
    const params = new URLSearchParams({
      per_page: String(GONGFENG_PAGE_SIZE),
      order_by: 'updated_at',
      sort: 'desc',
      ...query,
    });
    const { data, headers } = await this.client.get<RawMr[]>(`/projects/${projectId(owner, repo)}/merge_requests?${params}`);
    const items = asArray<RawMr>(data);
    return { items, total: parseXTotal(headers), full: items.length === GONGFENG_PAGE_SIZE };
  }

  async listPullRequests(owner: string, repo: string, options: ListPullRequestsOptions): Promise<ListPullRequestsResult> {
    const numberMatch = options.search?.trim().match(/^#?(\d+)$/);
    if (numberMatch) {
      try {
        const mr = await this.getRaw(owner, repo, Number(numberMatch[1]));
        const pr = this.mapMr(owner, repo, mr);
        return { items: options.states.includes(pr.state) ? [pr] : [], hasMore: false, totalCount: options.states.includes(pr.state) ? 1 : 0 };
      } catch (err) {
        if (isNotFound(err)) return { items: [], hasMore: false, totalCount: 0 };
        throw err;
      }
    }

    const query: Record<string, string> = { page: String(options.page) };
    const search = options.search?.trim();
    if (search) query.search = search;
    if (options.author === 'mine' || options.assignedToMe || options.reviewRequestedToMe) {
      const id = await this.userId();
      if (id && options.author === 'mine') query.author_id = id;
      if (id && options.assignedToMe) query.assignee_id = id;
      if (id && options.reviewRequestedToMe) query.reviewer_id = id;
    }

    const pages = await Promise.all(this.serverStates(options.states).map(state => {
      const q = { ...query };
      if (state) q.state = state;
      return this.fetchPage(owner, repo, q);
    }));

    const seen = new Set<number>();
    const items: PullRequestSummary[] = [];
    for (const page of pages) {
      for (const mr of page.items) {
        if (seen.has(mr.iid)) continue;
        seen.add(mr.iid);
        this.remember(owner, repo, mr);
        const pr = this.mapMr(owner, repo, mr);
        if (options.states.includes(pr.state)) items.push(pr);
      }
    }
    items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    const rawCount = pages.reduce((sum, page) => sum + page.items.length, 0);
    const dropped = items.length !== rawCount;
    const totals = pages.map(page => page.total);
    const totalCount = !dropped && totals.every((total): total is number => total !== undefined)
      ? totals.reduce((sum, total) => sum + total, 0)
      : undefined;
    return { items, hasMore: pages.some(page => page.full), totalCount };
  }

  private async getRaw(owner: string, repo: string, iid: number): Promise<RawMr> {
    const { data } = await this.client.get<RawMr>(`/projects/${projectId(owner, repo)}/merge_request/iid/${iid}`);
    this.remember(owner, repo, data);
    return data;
  }

  private async globalId(owner: string, repo: string, iid: number): Promise<number> {
    const key = this.idKey(owner, repo, iid);
    const cached = this.globalIds.get(key);
    if (cached) return cached;
    const mr = await this.getRaw(owner, repo, iid);
    return mr.id;
  }

  /** Subresources are documented against the global id. Some hosts accept the iid in that spot; remember which one answered. */
  private readonly idStyle = new Map<string, 'id' | 'iid'>();

  private async resourcePath(owner: string, repo: string, iid: number, suffix: string, style: 'id' | 'iid'): Promise<string> {
    const root = `/projects/${projectId(owner, repo)}/merge_request`;
    if (style === 'iid') return `${root}/iid/${iid}${suffix}`;
    return `${root}/${await this.globalId(owner, repo, iid)}${suffix}`;
  }

  private async subresource<T>(owner: string, repo: string, iid: number, suffix: string): Promise<T> {
    const key = this.idKey(owner, repo, iid);
    const style = this.idStyle.get(key) ?? 'id';
    try {
      const { data } = await this.client.get<T>(await this.resourcePath(owner, repo, iid, suffix, style));
      this.idStyle.set(key, style);
      return data;
    } catch (err) {
      // A later page 404 must not switch id styles; only the first miss falls back from global id to iid.
      if (this.idStyle.has(key) || style !== 'id' || !isNotFound(err)) throw err;
      const { data } = await this.client.get<T>(await this.resourcePath(owner, repo, iid, suffix, 'iid'));
      this.idStyle.set(key, 'iid');
      return data;
    }
  }

  async getPullRequestDetail(owner: string, repo: string, number: number): Promise<PullRequestDetail> {
    const mr = await this.getRaw(owner, repo, number);
    const [sourceRepoFullName, conflict] = await Promise.all([
      mr.source_project_id !== undefined && mr.source_project_id !== mr.target_project_id
        ? this.client.get<{ path_with_namespace?: string }>(`/projects/${mr.source_project_id}`)
          .then(({ data }) => data.path_with_namespace)
          .catch(() => undefined)
        : Promise.resolve(undefined),
      this.subresource<{ has_conflicts?: boolean; base_commit?: string }>(owner, repo, number, '/merge_conflict_check')
        .catch(() => undefined),
    ]);
    const commits = await this.listCommits(owner, repo, number).catch(() => [] as PullRequestCommit[]);
    const head = commits.reduce<PullRequestCommit | undefined>((latest, commit) => {
      if (!latest) return commit;
      return new Date(commit.authoredAt).getTime() > new Date(latest.authoredAt).getTime() ? commit : latest;
    }, undefined);
    const summary = this.mapMr(owner, repo, mr, sourceRepoFullName);
    const mergeableState: PullRequestDetail['mergeableState'] = !conflict
      ? (mr.has_conflicts === true ? 'conflicting' : mr.has_conflicts === false ? 'mergeable' : 'unknown')
      : conflict.has_conflicts ? 'conflicting' : 'mergeable';
    return {
      ...summary,
      description: mr.description ?? '',
      merged: mr.state === 'merged',
      mergeableState,
      headSha: head?.sha || mr.source_branch,
      baseSha: conflict?.base_commit || mr.target_branch,
      capabilities: CAPABILITIES,
      canWrite: false,
      reviewers: summary.reviewers ?? [],
      assignees: summary.assignees ?? [],
      labels: summary.labels ?? [],
    };
  }

  async listComments(owner: string, repo: string, number: number): Promise<PullRequestComment[]> {
    const notes: RawNote[] = [];
    for (let page = 1; page <= 20; page++) {
      let batch: RawNote[];
      try {
        batch = asArray<RawNote>(await this.subresource<RawNote[]>(owner, repo, number, `/comments?per_page=100&page=${page}`));
      } catch (err) {
        if (isNotFound(err) && notes.length > 0) break;
        throw err;
      }
      notes.push(...batch);
      if (batch.length < 100) break;
    }
    return notes.filter(note => !note.system).map(note => this.mapNote(note));
  }

  private mapNote(note: RawNote): PullRequestComment {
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

  async postComment(owner: string, repo: string, number: number, body: string): Promise<PostCommentResult> {
    try {
      const path = await this.resourcePath(owner, repo, number, '/comments', this.idStyle.get(this.idKey(owner, repo, number)) ?? 'id');
      let note: RawNote;
      try {
        note = await this.client.form<RawNote>('POST', path, { note: body });
      } catch (err) {
        if (!isNotFound(err) || this.idStyle.get(this.idKey(owner, repo, number)) === 'iid') throw err;
        note = await this.client.form<RawNote>('POST', await this.resourcePath(owner, repo, number, '/comments', 'iid'), { note: body });
        this.idStyle.set(this.idKey(owner, repo, number), 'iid');
      }
      return { ok: true, comment: this.mapNote(note) };
    } catch (err) {
      return { ok: false, error: formatApiError(err) };
    }
  }

  async listChangedFiles(owner: string, repo: string, number: number): Promise<ChangedFile[]> {
    const files = await this.loadChangeFiles(owner, repo, number);
    return files.map(mapFile);
  }

  private async loadChangeFiles(owner: string, repo: string, number: number): Promise<RawFile[]> {
    const data = await this.subresource<{ files?: RawFile[]; changes?: RawFile[] }>(owner, repo, number, '/changes');
    const files = data.files ?? data.changes ?? [];
    this.rememberPatches(this.patchListKey('mr', owner, repo, number), files);
    return files;
  }

  /**
   * `URLSearchParams` encodes `/` as `%2F`. The file-blame docs require `%2f`, and some hosts 404 either encoded form.
   * Try the documented encoding, then the same path with slashes left literal.
   */
  private fileQueries(filePath: string, ref: string): string[] {
    const encoded = new URLSearchParams({ file_path: filePath, ref }).toString();
    const documented = encoded.replace(/%2F/g, '%2f');
    const slashes = `file_path=${filePath.split('/').map(part => encodeURIComponent(part)).join('/')}&ref=${encodeURIComponent(ref)}`;
    const queries = [encoded];
    if (documented !== encoded) queries.push(documented);
    if (!queries.includes(slashes)) queries.push(slashes);
    return queries;
  }

  private async readFile(owner: string, repo: string, filePath: string, ref: string): Promise<string> {
    const root = `/projects/${projectId(owner, repo)}/repository/files`;
    let empty = '';
    for (const query of this.fileQueries(filePath, ref)) {
      try {
        const { data } = await this.client.get<{ encoding?: string; content?: string }>(`${root}?${query}`);
        const text = decodeFileContent(data);
        // A 200 with null content is how an over-large file and a rejected path both look. Keep looking.
        if (text) return text;
        empty = text;
      } catch (err) {
        if (!(err instanceof HttpJsonError)) throw err;
      }
    }
    return empty;
  }

  async getFileDiff(owner: string, repo: string, number: number, file: ChangedFile, refs: FileDiffRefs): Promise<FileDiffContent> {
    const [beforeContent, afterContent] = await Promise.all([
      file.status === 'added' ? Promise.resolve('') : this.readFile(owner, repo, file.oldPath ?? file.path, refs.baseSha),
      file.status === 'deleted' ? Promise.resolve('') : this.readFile(owner, repo, file.path, refs.headSha),
    ]);
    if (beforeContent !== afterContent) return { path: file.path, oldPath: file.oldPath, beforeContent, afterContent };
    // Blob reads 404 into '' and a wrong ref returns the same text twice. The diff editor then shows no change.
    // The changes list already carried this file's unified diff; rebuild the two sides from it.
    const patch = await this.patchFor(owner, repo, number, file, refs);
    const rebuilt = patch ? materializeUnifiedDiff(patch, beforeContent) : undefined;
    if (rebuilt) return { path: file.path, oldPath: file.oldPath, beforeContent: rebuilt.beforeContent, afterContent: rebuilt.afterContent };
    return { path: file.path, oldPath: file.oldPath, beforeContent, afterContent };
  }

  private patchListKey(kind: 'mr' | 'commit', owner: string, repo: string, id: string | number): string {
    return `${kind}:${owner}/${repo}#${id}`;
  }

  private rememberPatches(listKey: string, files: RawFile[]): void {
    for (const key of this.patches.keys()) {
      if (key.startsWith(`${listKey}\0`)) this.patches.delete(key);
    }
    for (const file of files) {
      const diff = file.diff ?? '';
      const path = file.new_path || file.old_path;
      if (path) this.patches.set(`${listKey}\0${path}`, diff);
      if (file.old_path && file.old_path !== path) this.patches.set(`${listKey}\0${file.old_path}`, diff);
    }
    this.patchLists.add(listKey);
  }

  private storedPatch(listKey: string, file: ChangedFile): string | undefined {
    if (!this.patchLists.has(listKey)) return undefined;
    const direct = this.patches.get(`${listKey}\0${file.path}`);
    if (direct !== undefined) return direct;
    if (file.oldPath) {
      const old = this.patches.get(`${listKey}\0${file.oldPath}`);
      if (old !== undefined) return old;
    }
    return '';
  }

  private async patchFor(owner: string, repo: string, number: number, file: ChangedFile, refs: FileDiffRefs): Promise<string | undefined> {
    const commit = refs.scope === 'commit';
    const listKey = commit
      ? this.patchListKey('commit', owner, repo, refs.headSha)
      : this.patchListKey('mr', owner, repo, number);
    let patch = this.storedPatch(listKey, file);
    if (patch === undefined) {
      try {
        if (commit) {
          const { data } = await this.client.get<RawFile[]>(`/projects/${projectId(owner, repo)}/repository/commits/${refs.headSha}/diff`);
          this.rememberPatches(listKey, asArray<RawFile>(data));
        } else {
          await this.loadChangeFiles(owner, repo, number);
        }
      } catch {
        return undefined;
      }
      patch = this.storedPatch(listKey, file) ?? '';
    }
    return patch || undefined;
  }

  async listCommits(owner: string, repo: string, number: number): Promise<PullRequestCommit[]> {
    const commits: PullRequestCommit[] = [];
    for (let page = 1; page <= 20; page++) {
      let batch: RawCommit[];
      try {
        batch = asArray<RawCommit>(await this.subresource<RawCommit[]>(owner, repo, number, `/commits?per_page=100&page=${page}`));
      } catch (err) {
        if (isNotFound(err) && commits.length > 0) break;
        throw err;
      }
      commits.push(...batch.map(commit => ({
        sha: commit.id,
        shortSha: commit.short_id,
        message: commit.message || commit.title || '',
        authorName: commit.author_name || 'unknown',
        authoredAt: commit.authored_date || commit.created_at || '',
        parentSha: commit.parent_ids?.[0],
      })));
      if (batch.length < 100) break;
    }
    commits.sort((a, b) => new Date(b.authoredAt).getTime() - new Date(a.authoredAt).getTime());
    return commits;
  }

  async listCommitFiles(owner: string, repo: string, sha: string): Promise<ChangedFile[]> {
    const { data } = await this.client.get<RawFile[]>(`/projects/${projectId(owner, repo)}/repository/commits/${sha}/diff`);
    const files = asArray<RawFile>(data);
    this.rememberPatches(this.patchListKey('commit', owner, repo, sha), files);
    return files.map(mapFile);
  }

  async listChecks(): Promise<CiCheck[]> {
    return [];
  }

  async getChecksSummaries(): Promise<Map<number, PullRequestChecksSummary>> {
    return new Map();
  }

  async listEvents(): Promise<PullRequestEvent[]> {
    return [];
  }

  async listBranches(owner: string, repo: string): Promise<string[]> {
    const names: string[] = [];
    for (let page = 1; page <= 50; page++) {
      const { data } = await this.client.get<{ name: string }[]>(
        `/projects/${projectId(owner, repo)}/repository/branches?per_page=100&page=${page}`,
      );
      const batch = asArray<{ name: string }>(data);
      names.push(...batch.map(branch => branch.name).filter(Boolean));
      if (batch.length < 100) break;
    }
    return names;
  }

  async listCollaborators(owner: string, repo: string): Promise<PullRequestUser[]> {
    try {
      const users: PullRequestUser[] = [];
      for (let page = 1; page <= 20; page++) {
        const { data } = await this.client.get<GongfengUser[]>(
          `/projects/${projectId(owner, repo)}/members?per_page=100&page=${page}`,
        );
        const batch = asArray<GongfengUser>(data);
        users.push(...mapUsers(this.client.host, batch));
        if (batch.length < 100) break;
      }
      return users;
    } catch (err) {
      if (err instanceof HttpJsonError) return [];
      throw err;
    }
  }

  async listAvailableLabels(): Promise<PullRequestLabel[]> {
    return [];
  }

  async createPullRequest(owner: string, repo: string, input: CreatePullRequestInput): Promise<CreatePullRequestResult> {
    try {
      const mr = await this.client.form<RawMr>('POST', `/projects/${projectId(owner, repo)}/merge_requests`, {
        source_branch: input.sourceBranch,
        target_branch: input.targetBranch,
        title: input.draft ? `WIP: ${input.title}` : input.title,
        description: input.description,
      });
      this.remember(owner, repo, mr);
      return { ok: true, pr: this.mapMr(owner, repo, mr) };
    } catch (err) {
      return { ok: false, error: formatApiError(err) };
    }
  }

  async updatePullRequest(): Promise<ActionResult> { return unsupported(); }
  async updateReviewers(): Promise<ActionResult> { return unsupported(); }
  async updateAssignees(): Promise<UnsupportedResult> { return unsupported(); }
  async updateLabels(): Promise<UnsupportedResult> { return unsupported(); }
  async updateComment(): Promise<PostCommentResult> { return { ok: false, error: unsupported().error }; }
  async deleteComment(): Promise<ActionResult> { return unsupported(); }
  async hideComment(): Promise<UnsupportedResult> { return unsupported(); }
  async unhideComment(): Promise<UnsupportedResult> { return unsupported(); }
  async mergePullRequest(_owner: string, _repo: string, _number: number, _strategy: MergeStrategy): Promise<ActionResult> { return unsupported(); }
  async deleteBranch(): Promise<ActionResult> { return unsupported(); }
  async closePullRequest(): Promise<ActionResult> { return unsupported(); }
  async reopenPullRequest(): Promise<UnsupportedResult> { return unsupported(); }
  async submitReview(_owner: string, _repo: string, _number: number, _input: SubmitReviewInput): Promise<UnsupportedResult> { return unsupported(); }
}
