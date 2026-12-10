import '../shared/l10n';
import * as l10n from '@vscode/l10n';
import React, { useEffect, useCallback, useRef, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useLogStore } from './store/logStore';
import { BranchSidebar } from './components/BranchSidebar';
import { CommitList } from './components/CommitList';
import { CommitDetail } from './components/CommitDetail';
import { CommitFiltersBar, RepoTabs, compareLabels } from './components/CommitFiltersBar';
import { assignLanes } from './utils/graphLayout';
import { insertWorkingTreeRows, workingTreeRow } from './utils/workingTree';
import type { GraphLayout } from './utils/graphLayout';
import { ResizeHandle } from '../shared/ResizeHandle';
import { useResize } from '../shared/useResize';
import { getVsCodeApi } from '../shared/vscodeApi';
import { isEmbedded } from '../shared/embedded';
import { commitRevision, selectionGroups } from './utils/commitSelection';
import type { CommitSelection } from './utils/commitSelection';
import type { LogToHostMsg, HostToLogMsg, CompareRange, LogLayoutByLocation, LogViewLocation, CommitSelectionMode, RangeFileEntry, LogColumns } from '../../host/types/messages';
import type { CommitNode } from '../shared/types';
import { fileMatchesPath } from './utils/pathFilter';

function generateId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// Commits per page. The ceiling on the graph as a whole is the host's
// gitcharm.graphMaxCommits, which clamps every request and reports the last batch,
// so there is nothing to bound here.
const PAGE_SIZE = 150;

// How long a multi-commit selection has to stay put before its files are asked for
const RANGE_REQUEST_DEBOUNCE_MS = 150;

// Layout preferences embedded in the HTML, so a hidden sidebar never flashes on load.
const initialLayout: LogLayoutByLocation = (window as Window & { __INITIAL_CONFIG__?: { logLayout?: LogLayoutByLocation } })
  .__INITIAL_CONFIG__?.logLayout ?? {
    panel: { sidebarHidden: false },
    sideBar: { sidebarHidden: true },
  };

// VS Code doesn't tell a view which container it is in: a Log taller than it is wide is
// in the left or right side bar. The undocked panel is an editor tab, so always 'panel'.
function detectViewLocation(): LogViewLocation {
  if (isEmbedded()) return 'panel';
  const { innerWidth, innerHeight } = window;
  return innerWidth > 0 && innerHeight > innerWidth ? 'sideBar' : 'panel';
}


function App() {
  const store = useLogStore();
  const pendingRef = useRef<Map<string, (msg: HostToLogMsg) => void>>(new Map());
  const { panelRef: sidebarRef, onMouseDown: onSidebarResize } = useResize({ id: 'log.branches', axis: 'x', side: 'before', initial: 250, min: 120 });
  const { panelRef: detailRef, onMouseDown: onDetailResize } = useResize({ id: 'log.detail', axis: 'x', side: 'after', initial: 380, min: 200 });
  const [detailCollapsed, setDetailCollapsed] = useState(false);
  const [layoutByLocation, setLayoutByLocation] = useState(initialLayout);
  const [columns, setColumns] = useState<LogColumns>({ graph: true, author: true, avatar: true, date: true, hash: true, refs: true });
  const [viewLocation, setViewLocation] = useState(detectViewLocation);
  const { sidebarHidden } = layoutByLocation[viewLocation];
  const [themeVersion, setThemeVersion] = useState(0);
  const [multiSelectedCommits, setMultiSelectedCommits] = useState<CommitNode[]>([]);
  // The selection shown in the detail pane, its commits oldest first
  const [commitSelection, setCommitSelection] = useState<CommitSelection | null>(null);
  const [selectionMode, setSelectionMode] = useState<CommitSelectionMode>('combined');
  const [rangeFiles, setRangeFiles] = useState<RangeFileEntry[]>([]);
  const [loadingRangeFiles, setLoadingRangeFiles] = useState(false);
  const rangeRequestKeyRef = useRef('');
  // Path the current commitFiles were loaded for. A followed file can come back under
  // its old name, which an exact match against the current path would hide.
  const commitFileScopeRef = useRef<{ path: string; follow: boolean } | null>(null);

  useEffect(() => {
    const obs = new MutationObserver(() => setThemeVersion(v => v + 1));
    obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reloadRef = useRef<() => void>(() => {});
  const filterRepoRef = useRef<(repoId: string | null, branch?: string | null) => void>(() => {});
  const showHistoryRef = useRef<(repoId: string, path: string, follow: boolean) => void>(() => {});
  const clearFiltersRef = useRef<() => void>(() => {});
  const setCompareModeRef = useRef<(active: boolean) => void>(() => {});
  // Prevents concurrent requests
  const loadingInFlightRef = useRef(false);
  // Current requestId — used to discard responses from superseded requests
  const activeRequestIdRef = useRef<string | null>(null);

  const send = useCallback((msg: LogToHostMsg) => {
    getVsCodeApi().postMessage(msg);
  }, []);

  const request = useCallback(<T extends HostToLogMsg>(msg: LogToHostMsg): Promise<T> => {
    return new Promise((resolve) => {
      const reqId = generateId();
      const m = { ...msg, requestId: reqId } as LogToHostMsg & { requestId: string };
      pendingRef.current.set(reqId, r => resolve(r as T));
      getVsCodeApi().postMessage(m);
    });
  }, []);

  // Comparing snapshots only makes sense between two commits of one repo
  const canCompareSnapshots = multiSelectedCommits.length === 2 && multiSelectedCommits[0].repoId === multiSelectedCommits[1].repoId;
  const effectiveMode: CommitSelectionMode = canCompareSnapshots ? selectionMode : 'combined';
  const selectedRangeKey = multiSelectedCommits.length >= 2
    ? `${effectiveMode}|${multiSelectedCommits.map(c => `${c.repoId}:${commitRevision(c)}`).sort().join('|')}`
    : '';
  rangeRequestKeyRef.current = selectedRangeKey;

  useEffect(() => {
    if (!selectedRangeKey) {
      setCommitSelection(null);
      setRangeFiles([]);
      setLoadingRangeFiles(false);
      return;
    }

    const commits = multiSelectedCommits;
    const byRevision = new Map(commits.map(c => [`${c.repoId}:${commitRevision(c)}`, c]));
    const byDate = [...commits].sort(
      (a, b) => new Date(a.committerDate).getTime() - new Date(b.committerDate).getTime(),
    );
    setCommitSelection({ commits: byDate, mode: effectiveMode });
    setRangeFiles([]);
    setLoadingRangeFiles(true);
    useLogStore.getState().selectFile(null);

    // Ctrl/Shift-clicking through the log changes the selection at every click — ask once it settles
    const timer = setTimeout(() => {
      request<Extract<HostToLogMsg, { type: 'LOG_RANGE_FILES_RESULT' }>>({
        type: 'LOG_REQUEST_RANGE_FILES',
        requestId: '',
        groups: selectionGroups(commits),
        mode: effectiveMode,
      }).then(msg => {
        if (rangeRequestKeyRef.current !== selectedRangeKey) return;
        // git's order beats the commit dates, which a rebase can leave out of order
        const ordered = Object.entries(msg.orderedHashes).flatMap(([repoId, hashes]) =>
          hashes.map(h => byRevision.get(`${repoId}:${h}`)).filter((c): c is CommitNode => !!c));
        if (ordered.length === commits.length && Object.keys(msg.orderedHashes).length === 1) {
          setCommitSelection({ commits: ordered, mode: effectiveMode });
        }
        setRangeFiles(msg.files);
        setLoadingRangeFiles(false);
      });
    }, RANGE_REQUEST_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [selectedRangeKey, request]);

  const handleMultiSelectionChange = useCallback((commits: CommitNode[]) => {
    setMultiSelectedCommits(commits);
    if (commits.length >= 2) setDetailCollapsed(false);
  }, []);

  useEffect(() => {
    const handler = (event: MessageEvent<HostToLogMsg>) => {
      const msg = event.data;
      if (!msg?.type) return;

      if ('requestId' in msg && msg.requestId && pendingRef.current.has(msg.requestId as string)) {
        const resolve = pendingRef.current.get(msg.requestId as string)!;
        pendingRef.current.delete(msg.requestId as string);
        resolve(msg);
        return;
      }

      switch (msg.type) {
        case 'LOG_INIT_DATA': {
          const prev = useLogStore.getState();
          const wasInitialized = prev.initialized;
          const curRepoId = prev.commitFilters.repoId;
          store.setRepos(msg.repos, msg.hasWorkspaceFolder, msg.activeProfile);
          store.setBranches(msg.branches);
          if (msg.iconTheme) store.setIconTheme(msg.iconTheme);
          if (msg.layout) setLayoutByLocation(msg.layout);
          if (msg.columns) setColumns(msg.columns);
          const nextRepoId = msg.repos.length > 0
            ? (curRepoId && msg.repos.some(r => r.id === curRepoId) ? curRepoId : msg.repos[0].id)
            : null;
          if (nextRepoId !== curRepoId) {
            store.setCommitFilters({ repoId: nextRepoId });
            // Initial load (repoIds: []) already resolves to the first visible repo on the host;
            // only reload when the active repo changes after initialization (e.g. repo hidden/removed).
            if (wasInitialized) {
              reloadRef.current();
            }
          }
          break;
        }
        case 'LOG_COLUMNS':
          setColumns(msg.columns);
          break;
        case 'LOG_LAYOUT_PREFS':
          setLayoutByLocation(msg.layout);
          break;
        case 'LOG_CLEAR_FILTERS':
          clearFiltersRef.current();
          break;
        case 'LOG_SET_COMPARE_MODE':
          setCompareModeRef.current(msg.active);
          break;
        case 'LOG_COMMITS_BATCH': {
          const match = msg.requestId === activeRequestIdRef.current;
          if (!match) break;
          loadingInFlightRef.current = false;
          store.appendCommits(msg.commits, msg.isLast, msg.limitReached ? (msg.maxCommits ?? msg.commits.length) : null);
          if (msg.compareCounts) store.setCompareCounts(msg.compareCounts);
          break;
        }
        case 'LOG_COMMIT_FILES':
          // Only process responses that belong to the selected commit (no requestId = legacy broadcast)
          // Responses with requestId are handled by pendingRef or the popover's own listener
          if (!msg.requestId) store.setCommitFiles(msg.files);
          break;
        case 'LOG_REFS_UPDATE':
          store.updateBranches(msg.repoId, msg.branches);
          break;
        case 'LOG_TAGS_UPDATE':
          store.updateTags(msg.repoId, msg.tags);
          break;
        case 'LOG_REFRESH':
          reloadRef.current();
          break;
        case 'LOG_BRANCH_OP_RESULT':
          if (!msg.ok && msg.error) {
            console.error('Branch operation failed:', msg.error);
          }
          break;
        case 'LOG_SCROLL_TO_COMMIT':
          filterRepoRef.current(msg.repoId, null);
          store.setPendingScrollTarget({ hash: msg.hash, repoId: msg.repoId });
          break;
        case 'LOG_FILTER_BY_REPO':
          filterRepoRef.current(msg.repoId, msg.branch ?? null);
          break;
        case 'LOG_SHOW_PATH_HISTORY':
          showHistoryRef.current(msg.repoId, msg.path, msg.follow);
          break;
        case 'LOG_WORKING_TREE_STATUS':
          store.setWorkingTree(msg.repos);
          break;
        case 'LOG_REMOTES_RESULT':
          break;
        case 'LOG_DESELECT_FILE': {
          const cur = store.selectedFile;
          if (cur && (msg.filePath.endsWith('/' + cur.path) || msg.filePath.endsWith('\\' + cur.path) || msg.filePath === cur.path)) {
            store.selectFile(null);
          }
          break;
        }
      }
    };
    window.addEventListener('message', handler);

    // Initial load
    const initReqId = generateId();
    activeRequestIdRef.current = initReqId;
    send({
      type: 'LOG_REQUEST_COMMITS',
      repoIds: [],
      limit: PAGE_SIZE,
      skip: 0,
      requestId: initReqId,
    });

    return () => window.removeEventListener('message', handler);
  }, []);


  // Every request asks for a longer prefix of the same traversal (skip is always 0)
  // rather than the next slice after a --skip. This keeps rows already on screen at
  // a stable index and lane: the list only ever grows at the tail, so a refresh —
  // which re-requests the same prefix — gets back exactly what is displayed instead
  // of a differently ordered list assembled from independently sorted pages.
  const sendAppendRequest = useCallback((f: import('./store/logStore').CommitFilters, limit: number = PAGE_SIZE) => {
    if (loadingInFlightRef.current) return;
    loadingInFlightRef.current = true;
    const reqId = generateId();
    activeRequestIdRef.current = reqId;
    useLogStore.getState().setBackgroundLoading(true);
    getVsCodeApi().postMessage({
      type: 'LOG_REQUEST_COMMITS',
      repoIds: f.repoId ? [f.repoId] : [],
      limit,
      skip: 0,
      requestId: reqId,
      filterText: f.text || undefined,
      filterAuthor: f.author || undefined,
      // Compare mode names its own refs, so the branch filter is not sent alongside it
      filterBranch: f.compare ? undefined : (f.branch || undefined),
      filterPath: f.path || undefined,
      filterFollow: f.path && f.pathFollow ? true : undefined,
      compare: f.compare ?? undefined,
      // git --after and --before are exclusive; use time suffixes to make the range fully inclusive
      filterDateFrom: f.dateFrom ? `${f.dateFrom}T00:00:00` : undefined,
      filterDateTo: f.dateTo ? `${f.dateTo}T23:59:59` : undefined,
    } satisfies LogToHostMsg);
  }, []);

  const loadMore = useCallback(() => {
    const s = useLogStore.getState();
    if (loadingInFlightRef.current || !s.hasMore) return;
    s.beginReload();
    sendAppendRequest(s.commitFilters, s.commits.length + PAGE_SIZE);
  }, [sendAppendRequest]);

  const reloadCommits = useCallback((overrides?: Partial<import('./store/logStore').CommitFilters>) => {
    loadingInFlightRef.current = false;
    const f = { ...useLogStore.getState().commitFilters, ...overrides };
    useLogStore.getState().resetCommits();
    sendAppendRequest(f);
  }, [sendAppendRequest]);

  // Refresh triggered by a repo change (not by the user changing filters): keep the
  // existing rows visible and swap them for the fresh ones when they arrive, so the
  // skeleton only ever appears on a cold start. Re-request as many commits as are
  // currently loaded, so a deep-scrolled list doesn't shrink and jump under the user.
  const refreshCommits = useCallback(() => {
    loadingInFlightRef.current = false;
    const s = useLogStore.getState();
    if (s.commits.length === 0) {
      reloadCommits();
      return;
    }
    // Round up to whole pages. Asking for more than the ceiling allows is fine — the
    // host clamps it — but asking for less than is loaded would truncate the list and
    // drop rows out from under the viewport.
    const limit = Math.ceil(s.commits.length / PAGE_SIZE) * PAGE_SIZE;
    s.beginReload();
    sendAppendRequest(s.commitFilters, limit);
  }, [sendAppendRequest, reloadCommits]);

  // Keep reloadRef current so the message handler (mounted once) always calls the latest version
  reloadRef.current = refreshCommits;

  const handleLoadMore = useCallback(() => {
    loadMore();
  }, [loadMore]);

  // When a commit is selected, load its files. The path filter limits that list too.
  useEffect(() => {
    const selectedCommit = useLogStore.getState().selectedCommit;
    if (!selectedCommit) return;
    const { path, pathFollow } = useLogStore.getState().commitFilters;
    const apply = (files: Array<{ path: string; status: string; added?: number; removed?: number; oldPath?: string }>) => {
      const matched = path ? files.filter(file => fileMatchesPath(path, pathFollow, file)) : files;
      commitFileScopeRef.current = { path, follow: pathFollow };
      useLogStore.getState().setCommitFiles(matched);
    };
    // So does the working-tree row: its files come with every status update
    if (selectedCommit.isWorkingTree) {
      apply(useLogStore.getState().workingTree[selectedCommit.repoId] ?? []);
      return;
    }
    // Selecting a commit clears the list. Drop the previous commit's scope with it,
    // or the next path would be treated as already loaded.
    const loaded = useLogStore.getState().commitFiles;
    if (loaded.length === 0) commitFileScopeRef.current = null;
    const scope = commitFileScopeRef.current;
    // A whole-commit list can be narrowed in the view. A list already limited to
    // another path, or a followed rename, has to be asked for again.
    const alreadyForThisPath = !!scope && scope.path === path && scope.follow === pathFollow;
    const loadedFor = scope?.path ?? '';
    // The loaded list is complete for this path when it covers the whole commit, or a parent directory.
    const canNarrowLocally = !pathFollow && !scope?.follow && loaded.length > 0 && (
      loadedFor === '' || path === loadedFor || path.startsWith(`${loadedFor}/`)
    );
    if (!alreadyForThisPath && !canNarrowLocally) useLogStore.getState().setLoadingFiles(true);
    const reqId = generateId();
    const hash = selectedCommit.hash;
    const repoId = selectedCommit.repoId;
    pendingRef.current.set(reqId, (msg) => {
      if (msg.type !== 'LOG_COMMIT_FILES') return;
      const live = useLogStore.getState();
      const liveCommit = live.selectedCommit;
      if (!liveCommit || liveCommit.hash !== hash || liveCommit.repoId !== repoId) return;
      if ((live.commitFilters.path || '') !== path || live.commitFilters.pathFollow !== pathFollow) return;
      commitFileScopeRef.current = { path, follow: pathFollow };
      live.setCommitFiles(msg.files);
    });
    getVsCodeApi().postMessage({
      type: 'LOG_REQUEST_COMMIT_FILES',
      requestId: reqId,
      repoId,
      hash,
      parents: selectedCommit.parents,
      ...(path ? { filterPath: path, ...(pathFollow ? { filterFollow: true } : {}) } : {}),
    } satisfies LogToHostMsg);
  }, [store.fileLoadSeq, store.commitFilters.path, store.commitFilters.pathFollow]);

  const pathFilter = store.commitFilters.path;
  const pathFollow = store.commitFilters.pathFollow;
  const detailFiles = useMemo(() => {
    if (commitSelection) return pathFilter ? rangeFiles.filter(file => fileMatchesPath(pathFilter, pathFollow, file)) : rangeFiles;
    const scope = commitFileScopeRef.current;
    if (!pathFilter || (scope?.path === pathFilter && scope.follow === pathFollow)) return store.commitFiles;
    return store.commitFiles.filter(file => fileMatchesPath(pathFilter, pathFollow, file));
  }, [commitSelection, rangeFiles, store.commitFiles, pathFilter, pathFollow]);

  useEffect(() => {
    const selected = store.selectedFile;
    if (!pathFilter || !selected) return;
    if (detailFiles.some(file => file.path === selected.path)) return;
    useLogStore.getState().selectFile(null);
  }, [detailFiles, pathFilter, store.selectedFile]);

  const repoColors = useMemo(() => {
    const map: Record<string, string> = {};
    store.repos.forEach(r => { map[r.id] = r.color; });
    return map;
  }, [store.repos]);

  // Compare mode on its defaults (HEAD not in the default branch) is a view, not a filter; while it is
  // on, the branch filter is only kept for when compare mode ends, so it doesn't count either.
  const compare = store.commitFilters.compare;
  const isFiltered = !!(
    store.commitFilters.text ||
    store.commitFilters.author ||
    store.commitFilters.dateFrom ||
    store.commitFilters.dateTo ||
    (compare ? compare.base || compare.target : store.commitFilters.branch) ||
    store.commitFilters.path
  );

  // Labels describe the repos actually in view: the filtered repo, or all of them
  const compareEmptyState = useMemo(() => {
    const compare = store.commitFilters.compare;
    if (!compare) return undefined;
    if (store.commitFilters.text || store.commitFilters.author || store.commitFilters.dateFrom || store.commitFilters.dateTo) {
      return { title: l10n.t('No commits in this range match the filters') };
    }
    const inView = store.commitFilters.repoId
      ? store.repos.filter(r => r.id === store.commitFilters.repoId)
      : store.repos;
    const { target, base } = compareLabels(compare, inView);
    switch (compare.mode ?? 'ahead') {
      case 'behind': return { title: l10n.t("No commits on {0} that aren't on {1}", base, target) };
      case 'both': return { title: l10n.t('{0} and {1} point to the same commit', target, base) };
      default: return { title: l10n.t("No commits on {0} that aren't on {1}", target, base) };
    }
  }, [store.commitFilters.compare, store.commitFilters.repoId, store.repos, store.commitFilters.text, store.commitFilters.author, store.commitFilters.dateFrom, store.commitFilters.dateTo]);

  // Names for the side markers of a compare of both sides
  const compareSideLabels = useMemo(() => {
    const compare = store.commitFilters.compare;
    if (compare?.mode !== 'both') return undefined;
    const inView = store.commitFilters.repoId ? store.repos.filter(r => r.id === store.commitFilters.repoId) : store.repos;
    const { target, base } = compareLabels(compare, inView);
    return { target, base };
  }, [store.commitFilters.compare, store.commitFilters.repoId, store.repos]);

  const currentBranchByRepo = useMemo(() => {
    const map: Record<string, string> = {};
    store.branches.forEach(b => { if (b.isHead && !b.isRemote) map[b.repoId] = b.name; });
    return map;
  }, [store.branches]);

  // Authoritative HEAD hash per repo — from branch metadata, not commit refs.
  // Used to show the HEAD badge on exactly the right commit regardless of ref timing.
  const headHashByRepo = useMemo(() => {
    const map: Record<string, string> = {};
    store.branches.forEach(b => {
      if (!b.isRemote && b.isHead) {
        if (b.lastCommitHash) map[b.repoId] = b.lastCommitHash;
        else if (b.detachedFullHash) map[b.repoId] = b.detachedFullHash;
      }
    });
    return map;
  }, [store.branches]);

  const commitsWithStashes = store.commits;

  // One "Uncommitted Changes" row per repo with changes, on top of its HEAD. It stands for
  // the checked-out branch's next commit, so views that don't show that branch as it is
  // leave it out: compare mode, a search or date filter, another branch's filter.
  const workingTreeRows = useMemo(() => {
    const f = store.commitFilters;
    if (f.compare || f.text || f.author || f.dateFrom || f.dateTo) return [];
    // Until the first batch lands the list must stay empty, so the skeleton keeps showing
    if (store.commits.length === 0 && store.hasMore) return [];
    const visibleRepoIds = new Set(store.repos.map(r => r.id));
    return Object.entries(store.workingTree)
      .filter(([repoId]) => visibleRepoIds.has(repoId)
        && (!f.repoId || f.repoId === repoId)
        && (!f.branch || f.branch === currentBranchByRepo[repoId]))
      .map(([repoId, files]) => {
        const matched = f.path
          ? files.filter(file => fileMatchesPath(f.path, f.pathFollow, file))
          : files;
        return matched.length > 0
          ? workingTreeRow(repoId, matched.length, headHashByRepo[repoId], currentBranchByRepo[repoId], store.activeProfile)
          : null;
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }, [store.workingTree, store.commitFilters, store.commits.length, store.hasMore, store.repos, currentBranchByRepo, headHashByRepo, store.activeProfile]);

  const graphCommits = useMemo(
    () => insertWorkingTreeRows(commitsWithStashes, workingTreeRows),
    [commitsWithStashes, workingTreeRows],
  );

  // assignLanes is expensive — run it off the render path via useEffect + rAF
  // so scroll events never block the UI thread waiting for layout recalc.
  const [graphLayout, setGraphLayout] = useState<GraphLayout>(() =>
    assignLanes(graphCommits, isFiltered)
  );

  const layoutRafRef = useRef<number | null>(null);
  const pendingCommitsRef = useRef(graphCommits);
  const pendingFilteredRef = useRef(isFiltered);
  pendingCommitsRef.current = graphCommits;
  pendingFilteredRef.current = isFiltered;

  useEffect(() => {
    if (layoutRafRef.current !== null) cancelAnimationFrame(layoutRafRef.current);
    layoutRafRef.current = requestAnimationFrame(() => {
      layoutRafRef.current = null;
      setGraphLayout(assignLanes(pendingCommitsRef.current, pendingFilteredRef.current));
    });
    return () => { if (layoutRafRef.current !== null) cancelAnimationFrame(layoutRafRef.current); };
  }, [graphCommits, isFiltered, themeVersion]);

  const newestSelected = commitSelection?.commits[commitSelection.commits.length - 1];
  const selectedRepoColor = newestSelected
    ? repoColors[newestSelected.repoId]
    : store.selectedCommit
      ? repoColors[store.selectedCommit.repoId]
      : undefined;

  // text/author are debounced inside DebouncedInput; branch/date/repo fire immediately
  const handleFilterChange = useCallback((key: keyof import('./store/logStore').CommitFilters, value: string) => {
    // Picking a branch (from the sidebar or the branch picker) means "show this branch", so it ends compare mode
    const update = key === 'branch'
      ? { branch: value, compare: null }
      : key === 'path'
        ? { path: value, pathFollow: false }
        : { [key]: value };
    store.setCommitFilters(update);
    if (key === 'text' || key === 'author' || key === 'path') {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = setTimeout(() => reloadCommits(update), 0);
    } else {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      reloadCommits(update);
    }
  }, [reloadCommits]);

  const handleRepoChange = useCallback((repoId: string) => {
    store.setCommitFilters({ repoId });
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    reloadCommits({ repoId });
  }, [reloadCommits]);

  const handleCompareChange = useCallback((compare: CompareRange | null) => {
    // The counts don't depend on the mode: switching it keeps them until the new ones land
    const prev = useLogStore.getState().commitFilters.compare;
    if (!compare || !prev || compare.base !== prev.base || compare.target !== prev.target) store.setCompareCounts(null);
    store.setCommitFilters({ compare });
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    reloadCommits({ compare });
  }, [reloadCommits]);

  filterRepoRef.current = (repoId: string | null, branch?: string | null) => {
    const resolvedRepoId = repoId ?? useLogStore.getState().repos[0]?.id ?? null;
    const filters: { repoId: string | null; branch?: string; compare?: null } = { repoId: resolvedRepoId };
    // Revealing a branch from elsewhere in the editor means "show this branch", so it ends compare mode
    if (branch) { filters.branch = branch; filters.compare = null; }
    store.setCommitFilters(filters);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    reloadCommits(filters);
  };

  showHistoryRef.current = (repoId: string, path: string, follow: boolean) => {
    const prev = useLogStore.getState();
    // File and directory history is the current checkout, not every branch.
    const head = prev.branches.find(b => b.repoId === repoId && b.isHead && !b.isRemote);
    if (prev.commitFilters.compare) store.setCompareCounts(null);
    const switchingRepo = prev.commitFilters.repoId !== repoId;
    const update = {
      ...(switchingRepo ? { text: '', author: '', dateFrom: '', dateTo: '' } : {}),
      repoId,
      path,
      pathFollow: follow,
      branch: head?.name || 'HEAD',
      compare: null,
    };
    store.setCommitFilters(update);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    reloadCommits(update);
  };

  // Compare toggle from the title bar: entering starts from the defaults (HEAD not in the default branch)
  setCompareModeRef.current = (active: boolean) => {
    if (active === !!useLogStore.getState().commitFilters.compare) return;
    handleCompareChange(active ? { base: '', target: '' } : null);
  };

  // "Clear Filters" from the title bar: the repository tab stays, since it is always on screen.
  // In compare mode it resets the compared branches to the defaults and stays in compare mode, in the same compare mode.
  clearFiltersRef.current = () => {
    const current = useLogStore.getState().commitFilters.compare;
    const cleared = current
      ? { text: '', author: '', path: '', pathFollow: false, dateFrom: '', dateTo: '', compare: { base: '', target: '', mode: current.mode } }
      : { text: '', author: '', path: '', pathFollow: false, branch: '', dateFrom: '', dateTo: '' };
    if (current && (current.base || current.target)) store.setCompareCounts(null);
    store.setCommitFilters(cleared);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    reloadCommits(cleared);
  };

  // Follow the view as the user moves or resizes it, and tell the host so the
  // title bar toggles reflect this location's preferences.
  useEffect(() => {
    if (isEmbedded()) return;
    const onResize = () => setViewLocation(detectViewLocation());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!isEmbedded()) send({ type: 'LOG_VIEW_LOCATION', location: viewLocation });
  }, [viewLocation, send]);

  // Lets the title bar offer "Clear Filters" only while a filter is applied.
  useEffect(() => {
    send({ type: 'LOG_FILTERS_ACTIVE', active: isFiltered });
  }, [isFiltered, send]);

  // Lets the title bar show the compare toggle in its current state.
  const compareActive = !!store.commitFilters.compare;
  useEffect(() => {
    send({ type: 'LOG_COMPARE_ACTIVE', active: compareActive });
  }, [compareActive, send]);

  const activeRepoId = store.commitFilters.repoId;
  const sidebarBranches = useMemo(
    () => activeRepoId ? store.branches.filter(b => b.repoId === activeRepoId) : store.branches,
    [store.branches, activeRepoId]
  );
  const sidebarTags = useMemo(
    () => activeRepoId ? store.tags.filter(t => t.repoId === activeRepoId) : store.tags,
    [store.tags, activeRepoId]
  );
  const workingTreeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [repoId, files] of Object.entries(store.workingTree)) {
      if (files.length > 0) counts[repoId] = files.length;
    }
    return counts;
  }, [store.workingTree]);

  const hasSelectedCommit = !!store.selectedCommit || !!commitSelection;

  const showNoRepo = store.repos.length === 0 && store.initialized;
  const noRepoOverlay = showNoRepo ? (
    <div style={noRepoOverlayStyle}>
      {!store.hasWorkspaceFolder ? (
        <>
          <div style={{ textAlign: 'center', color: 'var(--vscode-foreground)', fontSize: '13px', lineHeight: '1.5', opacity: 0.8 }}>
            {l10n.t('You have not yet opened a folder.')}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', maxWidth: '200px' }}>
            <button style={initRepoBtnStyle} onClick={() => send({ type: 'LOG_OPEN_FOLDER' })}>{l10n.t('Open Folder')}</button>
            <button style={initRepoBtnStyle} onClick={() => send({ type: 'LOG_CLONE_REPO' })}>{l10n.t('Clone Repository')}</button>
          </div>
        </>
      ) : (
        <>
          <div style={{ textAlign: 'center', color: 'var(--vscode-foreground)', fontSize: '13px', lineHeight: '1.5', opacity: 0.8 }}>
            {l10n.t("The folder currently open doesn't have a Git repository. You can initialize a repository which will enable source control features powered by Git.")}
          </div>
          <button style={initRepoBtnStyle} onClick={() => send({ type: 'LOG_INIT_REPO' })}>
            {l10n.t('Initialize Repository')}
          </button>
        </>
      )}
    </div>
  ) : null;

  // Single-file history: the commit subject opens that file's diff. The row stays selected.
  const openHistoryFile = useCallback((commit: CommitNode) => {
    const live = useLogStore.getState();
    const { path, pathFollow } = live.commitFilters;
    if (!path || !pathFollow) return;
    const selected = live.selectedCommit;
    if (!selected || selected.hash !== commit.hash || selected.repoId !== commit.repoId) {
      live.selectCommit(commit);
    }
    setDetailCollapsed(false);
    if (commit.isWorkingTree) {
      const file = (live.workingTree[commit.repoId] ?? []).find(f => fileMatchesPath(path, true, f));
      if (!file) return;
      getVsCodeApi().postMessage({
        type: 'LOG_OPEN_WORKING_TREE_FILE_DIFF',
        repoId: commit.repoId,
        filePath: file.path,
        fileStatus: file.status,
        ...(file.oldPath ? { oldPath: file.oldPath } : {}),
      } satisfies LogToHostMsg);
      return;
    }
    getVsCodeApi().postMessage({
      type: 'LOG_OPEN_HISTORY_FILE_DIFF',
      repoId: commit.repoId,
      hash: commit.hash,
      ...(commit.parents.length > 0 ? { parents: commit.parents } : {}),
      path,
    } satisfies LogToHostMsg);
  }, []);

  return (
    <div style={{ ...appStyle, position: 'relative' }} onContextMenu={e => e.preventDefault()}>
      {noRepoOverlay}
      <RepoTabs
        value={store.commitFilters.repoId}
        repos={store.repos}
        onChange={handleRepoChange}
      />

      {/* Main layout */}
      <div style={{ ...mainLayout, visibility: showNoRepo ? 'hidden' : 'visible' }}>
        {/* Branch sidebar — shown/hidden from the view title bar */}
        <div ref={sidebarRef} style={sidebarHidden ? sidebarSlotHidden : sidebarSlot}>
        <BranchSidebar
          repos={store.repos.filter(r => !r.isWorktree)}
          branches={sidebarBranches}
          tags={sidebarTags}
          workingTreeCounts={workingTreeCounts}
          filter={store.branchFilter}
          selectedBranchFilter={store.commitFilters.compare ? '' : store.commitFilters.branch}
          activeRepoId={store.commitFilters.repoId}
          onFilterChange={store.setBranchFilter}
          onBranchFilterSelect={useCallback((branchName: string) => {
            handleFilterChange('branch', branchName);
          }, [handleFilterChange])}
          onBranchFocus={(branch) => {
            if (branch.lastCommitHash) {
              store.setPendingScrollTarget({ hash: branch.lastCommitHash, repoId: branch.repoId });
            }
          }}
          onCheckout={(repoIds, branch) => {
            repoIds.forEach(repoId => {
              getVsCodeApi().postMessage({ type: 'LOG_CHECKOUT', requestId: generateId(), repoId, branchName: branch } satisfies LogToHostMsg);
            });
          }}
          onNewBranch={(repoIds, fromBranch) => {
            getVsCodeApi().postMessage({ type: 'LOG_NEW_BRANCH_FROM', repoIds, fromBranch } satisfies LogToHostMsg);
          }}
          onMerge={(repoId, from) => {
            const reqId = generateId();
            getVsCodeApi().postMessage({ type: 'LOG_MERGE', requestId: reqId, repoId, from } satisfies LogToHostMsg);
          }}
          onRebase={(repoId, onto) => {
            const reqId = generateId();
            getVsCodeApi().postMessage({ type: 'LOG_REBASE', requestId: reqId, repoId, onto } satisfies LogToHostMsg);
          }}
          onInteractiveRebase={(repoId, onto) => {
            getVsCodeApi().postMessage({ type: 'LOG_INTERACTIVE_REBASE', repoId, onto } satisfies LogToHostMsg);
          }}
          onRename={(repoIds, branchName) => {
            getVsCodeApi().postMessage({ type: 'LOG_RENAME_BRANCH_MULTI', requestId: generateId(), repoIds, oldName: branchName } satisfies LogToHostMsg);
          }}
          onDelete={(repoIds, branchName) => {
            getVsCodeApi().postMessage({ type: 'LOG_DELETE_BRANCH_MULTI', requestId: generateId(), repoIds, branchName } satisfies LogToHostMsg);
          }}
          onFetchRepo={(repoId) => {
            const reqId = generateId();
            getVsCodeApi().postMessage({ type: 'LOG_FETCH_REPO', requestId: reqId, repoId } satisfies LogToHostMsg);
          }}
          onPull={(repoIds, branchName) => {
            getVsCodeApi().postMessage({ type: 'LOG_PULL_BRANCH_PICK', repoIds, branchName } satisfies LogToHostMsg);
          }}
          onPush={(repoIds, branchName) => {
            getVsCodeApi().postMessage({ type: 'LOG_PUSH_BRANCH_PICK', repoIds, branchName } satisfies LogToHostMsg);
          }}
          onCheckoutTag={(repoIds, tagName) => {
            repoIds.forEach(repoId => {
              getVsCodeApi().postMessage({ type: 'LOG_CHECKOUT_TAG', requestId: generateId(), repoId, tagName } satisfies LogToHostMsg);
            });
          }}
          onMergeTag={(repoIds, tagName) => {
            getVsCodeApi().postMessage({ type: 'LOG_MERGE_TAG_MULTI', requestId: generateId(), repoIds, tagName } satisfies LogToHostMsg);
          }}
          onPushTag={(repoId, tagName) => {
            getVsCodeApi().postMessage({ type: 'LOG_PUSH_TAG_PICK', repoId, tagName } satisfies LogToHostMsg);
          }}
          onDiffWithWorkingTree={(refs, label) => {
            getVsCodeApi().postMessage({ type: 'LOG_DIFF_WITH_WORKING_TREE', label, refs } satisfies LogToHostMsg);
          }}
          onCompareDirectories={(repoId, ref, label) => {
            getVsCodeApi().postMessage({ type: 'LOG_COMPARE_DIRECTORIES', repoId, ref, label } satisfies LogToHostMsg);
          }}
          onDeleteTag={(repoIds, tagName) => {
            getVsCodeApi().postMessage({ type: 'LOG_DELETE_TAG_MULTI', requestId: generateId(), repoIds, tagName } satisfies LogToHostMsg);
          }}
          hidden={sidebarHidden}
        />
        {!sidebarHidden && (
          <ResizeHandle
            onMouseDown={onSidebarResize}
            style={sidebarResizeHandle}
          />
        )}
        </div>

        {/* Commit list (center). Its search sits in this column; branch search stays in the sidebar. */}
        <div style={commitColumn}>
          <CommitFiltersBar
            filters={store.commitFilters}
            branches={store.branches}
            tags={store.tags}
            repos={store.repos}
            onFilterChange={handleFilterChange}
            onCompareChange={handleCompareChange}
            compareCounts={store.compareCounts}
          />
          <CommitList
            layout={graphLayout}
            sourceCommits={graphCommits}
            selectedHash={store.selectedCommit ? `${store.selectedCommit.hash}:${store.selectedCommit.repoId}` : null}
            repos={store.repos}
            branches={store.branches}
            currentBranchByRepo={currentBranchByRepo}
            headHashByRepo={headHashByRepo}
            onSelect={(commit) => {
              const same = store.selectedCommit?.hash === commit.hash && store.selectedCommit?.repoId === commit.repoId;
              if (same) {
                if (detailCollapsed) { setDetailCollapsed(false); return; }
                store.selectCommit(null);
                return;
              }
              store.selectCommit(commit);
              setDetailCollapsed(false);
            }}
            onOpenHistoryFile={openHistoryFile}
            onMultiSelectionChange={handleMultiSelectionChange}
            onLoadMore={handleLoadMore}
            hasMore={store.hasMore}
            storeHasMore={store.hasMore}
            loading={store.loadingCommits}
            backgroundLoading={store.backgroundLoading}
            scrollTarget={store.pendingScrollTarget}
            onScrollTargetHandled={() => store.setPendingScrollTarget(null)}
            themeVersion={themeVersion}
            activeProfile={store.activeProfile}
            emptyState={compareEmptyState ?? (store.commitFilters.path
              ? { title: l10n.t('No commits found for this path') }
              : undefined)}
            compareSideLabels={compareSideLabels}
            commitLimitReached={store.hasMore ? null : store.commitLimitReached}
            hideDate={viewLocation === 'sideBar'}
            columns={columns}
          />
        </div>

        {hasSelectedCommit && !detailCollapsed && <ResizeHandle onMouseDown={onDetailResize} />}

        {/* Commit detail (right) */}
        {hasSelectedCommit && !detailCollapsed && (
          <div ref={detailRef} style={detailPane}>
            <CommitDetail
              commit={newestSelected ?? store.selectedCommit}
              selection={commitSelection ?? undefined}
              onSelectionModeChange={canCompareSnapshots ? setSelectionMode : undefined}
              files={detailFiles}
              pathFilter={pathFilter ? { path: pathFilter, follow: pathFollow } : undefined}
              selectedFile={store.selectedFile}
              loadingFiles={commitSelection ? loadingRangeFiles : store.loadingFiles}
              repoColor={selectedRepoColor}
              repoColors={repoColors}
              repos={store.repos}
              iconTheme={store.iconTheme}
              onSelectFile={store.selectFile}
              onClose={() => setDetailCollapsed(true)}
              refColors={graphLayout.refColors}
              themeVersion={themeVersion}
              activeProfile={store.activeProfile}
            />
          </div>
        )}
      </div>
    </div>
  );
}

const noRepoOverlayStyle: React.CSSProperties = {
  position: 'absolute', inset: 0, zIndex: 10,
  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
  gap: '12px', padding: '24px',
  background: 'var(--vscode-sideBar-background)', color: 'var(--vscode-foreground)',
  fontFamily: 'var(--vscode-font-family)',
};

const initRepoBtnStyle: React.CSSProperties = {
  background: 'var(--vscode-button-background)', color: 'var(--vscode-button-foreground)',
  border: 'none', borderRadius: '4px', padding: '6px 16px', cursor: 'pointer',
  fontSize: '13px', fontFamily: 'var(--vscode-font-family)', fontWeight: 500,
};

const appStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  height: '100vh',
  background: 'var(--vscode-editor-background)',
  color: 'var(--vscode-foreground)',
  fontFamily: 'var(--vscode-font-family)',
  fontSize: 'var(--vscode-font-size)',
  overflow: 'hidden',
  userSelect: 'none',
};


const mainLayout: React.CSSProperties = {
  display: 'flex',
  flex: 1,
  overflow: 'hidden',
  userSelect: 'none',
};

const sidebarSlot: React.CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexShrink: 0,
  zIndex: 2,
};

const sidebarSlotHidden: React.CSSProperties = {
  display: 'none',
};

// Sits on the sidebar's edge instead of taking a column, so the filter bars share one background.
const sidebarResizeHandle: React.CSSProperties = {
  position: 'absolute',
  top: 0,
  bottom: 0,
  right: 0,
  width: 4,
  flex: 'none',
  transform: 'translateX(50%)',
};

const commitColumn: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  // Lower bound for the side panels' splitters (see useResize).
  minWidth: '150px',
  overflow: 'hidden',
};

const detailPane: React.CSSProperties = {
  width: '380px',
  flexShrink: 0,
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  userSelect: 'text',
};

export { App as LogApp };

if (!isEmbedded()) createRoot(document.getElementById('root')!).render(<App />);
