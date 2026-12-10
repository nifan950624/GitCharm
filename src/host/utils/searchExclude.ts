import * as fs from 'fs';
import * as path from 'path';
import type { FileStatus, RepoMeta, WorkspaceStatus } from '../types/git';

export type SearchExcludeValue = boolean | { when?: string } | undefined;
export type SearchExcludeConfig = Record<string, SearchExcludeValue>;

export interface SearchExcludeMatchOptions {
  /** Case-insensitive path matching (Windows). Defaults to platform behavior. */
  caseInsensitive?: boolean;
  /** Checks a VS Code `{ when: "$(basename).ts" }` sibling condition for a matched path. */
  siblingExists?: (matchedRelativePath: string, whenPattern: string) => boolean;
}

interface CompiledPattern {
  regex: RegExp;
  dirOnly: boolean;
  when?: string;
}

const REGEX_SPECIAL = /[.+^$|()\\]/g;

/**
 * Expands top-level brace expressions like `a/{b,c}/d` (including nested braces)
 * into individual glob strings. Unmatched braces are left literal.
 */
function expandBraces(pattern: string): string[] {
  let depth = 0;
  let open = -1;
  let close = -1;
  const commas: number[] = [];

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '\\') { i++; continue; }
    if (ch === '{') {
      if (depth === 0) open = i;
      depth++;
    } else if (ch === ',' && depth === 1) {
      commas.push(i);
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && open !== -1) {
        close = i;
        break;
      }
    }
  }

  if (open === -1 || close === -1 || commas.length === 0) return [pattern];

  const prefix = pattern.slice(0, open);
  const suffix = pattern.slice(close + 1);
  const parts: string[] = [];
  let start = open + 1;
  for (const c of commas) {
    parts.push(pattern.slice(start, c));
    start = c + 1;
  }
  parts.push(pattern.slice(start, close));

  const out: string[] = [];
  for (const part of parts) {
    for (const expanded of expandBraces(prefix + part + suffix)) {
      out.push(expanded);
    }
  }
  return out;
}

/** Converts one brace-free VS Code glob pattern into a full-string RegExp for POSIX paths. */
function singleGlobToRegexSource(glob: string): string {
  let src = '';
  let i = 0;
  const n = glob.length;

  while (i < n) {
    const ch = glob[i];

    if (ch === '*') {
      if (glob[i + 1] === '*') {
        // Collapse consecutive '*' (e.g. '***' -> '**')
        while (glob[i + 1] === '*') i++;
        if (glob[i + 1] === '/') {
          // `**/` matches zero or more path segments
          src += '(?:.*/)?';
          i += 2;
        } else {
          src += '.*';
          i += 1;
        }
      } else {
        src += '[^/]*';
        i += 1;
      }
      continue;
    }

    if (ch === '?') {
      src += '[^/]';
      i += 1;
      continue;
    }

    if (ch === '[') {
      const end = glob.indexOf(']', i + 1);
      if (end !== -1) {
        let body = glob.slice(i + 1, end);
        if (body.startsWith('!') || body.startsWith('^')) {
          body = '^' + body.slice(1);
        }
        src += `[${body.replace(/\\/g, '\\\\')}]`;
        i = end + 1;
        continue;
      }
      src += '\\[';
      i += 1;
      continue;
    }

    if (ch === ']') {
      src += '\\]';
      i += 1;
      continue;
    }

    if (ch === '{' || ch === '}') {
      src += `\\${ch}`;
      i += 1;
      continue;
    }

    src += ch.replace(REGEX_SPECIAL, '\\$&');
    i += 1;
  }

  return src;
}

/** Compiles a VS Code glob pattern into a RegExp (POSIX `/`-separated paths). */
export function globToRegExp(pattern: string, caseInsensitive = process.platform === 'win32'): RegExp {
  const normalized = pattern.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  const variants = expandBraces(normalized).map(singleGlobToRegexSource);
  const body = variants.length === 1 ? variants[0] : `(?:${variants.join('|')})`;
  return new RegExp(`^${body}$`, caseInsensitive ? 'i' : '');
}

/**
 * Merges VS Code's `files.exclude` and `search.exclude` following VS Code's inheritance
 * semantics: `search.exclude` inherits all entries from `files.exclude` and can override
 * individual patterns (including setting a pattern to `false` to re-include it).
 */
export function mergeExcludeConfigs(
  filesExclude: SearchExcludeConfig | undefined,
  searchExclude: SearchExcludeConfig | undefined,
): SearchExcludeConfig {
  return { ...(filesExclude ?? {}), ...(searchExclude ?? {}) };
}

/**
 * Compiles a VS Code exclude map (typically merged `files.exclude` + `search.exclude`) into a
 * fast predicate over workspace-relative (POSIX `/`-separated) file paths.
 *
 * Matches VS Code's semantics:
 * - Entries with value `false` are skipped (explicitly un-excluded).
 * - A pattern matching any ancestor directory excludes every file beneath it.
 * - Patterns with a trailing `/` match directories only.
 * - Entries with `{ when: "$(basename).ext" }` apply when the sibling exists.
 */
export function compileSearchExcludeMatcher(
  config: SearchExcludeConfig | undefined,
  options?: SearchExcludeMatchOptions,
): (relativePath: string) => boolean {
  if (!config) return () => false;

  const caseInsensitive = options?.caseInsensitive ?? (process.platform === 'win32');
  const compiled: CompiledPattern[] = [];

  for (const [rawPattern, value] of Object.entries(config)) {
    if (!rawPattern) continue;
    let when: string | undefined;
    if (value === true) {
      // active
    } else if (typeof value === 'object' && value !== null && typeof value.when === 'string' && value.when.length > 0) {
      when = value.when;
    } else {
      continue;
    }

    const normalized = rawPattern.replace(/\\/g, '/');
    const dirOnly = normalized.endsWith('/');
    const trimmed = normalized.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!trimmed) continue;

    compiled.push({
      regex: globToRegExp(trimmed, caseInsensitive),
      dirOnly,
      when,
    });
  }

  if (compiled.length === 0) return () => false;

  return (rawRelativePath: string): boolean => {
    const normalized = rawRelativePath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
    if (!normalized) return false;

    const parts = normalized.split('/');
    // Check directory prefixes (0 .. parts.length - 2) and the full file path (parts.length - 1).
    for (let i = 0; i < parts.length; i++) {
      const candidate = i === parts.length - 1 ? normalized : parts.slice(0, i + 1).join('/');
      const isDir = i < parts.length - 1;

      for (const entry of compiled) {
        if (entry.dirOnly && !isDir) continue;
        if (!entry.regex.test(candidate)) continue;
        if (entry.when) {
          if (!options?.siblingExists?.(candidate, entry.when)) continue;
        }
        return true;
      }
    }

    return false;
  };
}

function defaultSiblingExists(baseDir: string, matchedRelativePath: string, whenPattern: string): boolean {
  const fullPath = path.join(baseDir, matchedRelativePath);
  const dir = path.dirname(fullPath);
  const base = path.basename(fullPath);
  const ext = path.extname(base);
  const basenameNoExt = ext ? base.slice(0, -ext.length) : base;
  const siblingName = whenPattern.replace(/\$\(basename\)/g, basenameNoExt);
  try {
    return fs.existsSync(path.join(dir, siblingName));
  } catch {
    return false;
  }
}

export interface RepoSearchExcludeScope {
  /** Base directory relative to which `search.exclude` patterns are evaluated (workspace folder or repo root). */
  baseDir: string;
  config: SearchExcludeConfig | undefined;
}

/**
 * Returns a shallow-cloned `WorkspaceStatus` whose matching files carry `searchExcluded: true`.
 * Never mutates the input status objects.
 */
export function annotateSearchExcluded(
  status: WorkspaceStatus,
  repos: RepoMeta[],
  resolveScope: (repoRoot: string) => RepoSearchExcludeScope,
): WorkspaceStatus {
  const metaById = new Map(repos.map(m => [m.id, m]));

  const nextRepos = status.repos.map(repo => {
    const repoRoot = metaById.get(repo.repoId)?.rootPath ?? repo.repoId;
    const { baseDir, config } = resolveScope(repoRoot);
    const matches = compileSearchExcludeMatcher(config, {
      siblingExists: (matchedRel, when) => defaultSiblingExists(baseDir, matchedRel, when),
    });

    const toRelative = (file: FileStatus): string => {
      if (file.absolutePath) {
        const rel = path.relative(baseDir, file.absolutePath);
        if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
          return rel.replace(/\\/g, '/');
        }
      }
      return file.path;
    };

    const tag = (file: FileStatus): FileStatus => {
      const excluded = matches(toRelative(file));
      return excluded ? { ...file, searchExcluded: true } : (file.searchExcluded ? { ...file, searchExcluded: false } : file);
    };

    return {
      ...repo,
      stagedFiles: repo.stagedFiles.map(tag),
      unstagedFiles: repo.unstagedFiles.map(tag),
    };
  });

  return { repos: nextRepos };
}
