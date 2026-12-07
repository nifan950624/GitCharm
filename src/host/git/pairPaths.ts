/** One file in a directory-to-directory comparison. Paths are repo-relative. */
export interface PathPair {
  /** Right-hand path when that side has the file, otherwise where a left-only file would be written. */
  path: string;
  oldPath?: string;
  status: 'A' | 'D' | 'M' | 'R';
  leftPath?: string;
  rightPath?: string;
}

export function normalizeDir(dir: string): string {
  return dir.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+|\/+$/g, '');
}

function relativeTo(root: string, file: string): string | undefined {
  const base = normalizeDir(root);
  const full = normalizeDir(file);
  if (!full) return undefined;
  if (!base) return full;
  if (full === base) return undefined;
  if (full.startsWith(`${base}/`)) return full.slice(base.length + 1);
  return undefined;
}

function joinDir(root: string, relative: string): string {
  const base = normalizeDir(root);
  return base ? `${base}/${relative}` : relative;
}

function basename(relative: string): string {
  const slash = relative.lastIndexOf('/');
  return slash < 0 ? relative : relative.slice(slash + 1);
}

/**
 * Pairs files under two directories. The same path relative to each directory is one file.
 * A basename that is left on exactly one file per side is paired as a rename. Everything
 * else stays only on the left (missing from the right) or only on the right.
 */
export function pairDirectoryFiles(leftFiles: string[], rightFiles: string[], leftRoot: string, rightRoot: string): PathPair[] {
  const leftByRel = new Map<string, string>();
  const rightByRel = new Map<string, string>();
  for (const file of leftFiles) {
    const relative = relativeTo(leftRoot, file);
    if (relative) leftByRel.set(relative, normalizeDir(file));
  }
  for (const file of rightFiles) {
    const relative = relativeTo(rightRoot, file);
    if (relative) rightByRel.set(relative, normalizeDir(file));
  }

  const pairs: PathPair[] = [];
  for (const [relative, leftPath] of leftByRel) {
    const rightPath = rightByRel.get(relative);
    if (!rightPath) continue;
    pairs.push({
      path: rightPath,
      ...(leftPath === rightPath ? {} : { oldPath: leftPath }),
      status: 'M',
      leftPath,
      rightPath,
    });
    leftByRel.delete(relative);
    rightByRel.delete(relative);
  }

  const leftByName = groupByBasename(leftByRel);
  const rightByName = groupByBasename(rightByRel);
  for (const [name, lefts] of leftByName) {
    const rights = rightByName.get(name);
    if (lefts.length !== 1 || !rights || rights.length !== 1) continue;
    const [leftRelative, leftPath] = lefts[0];
    const [rightRelative, rightPath] = rights[0];
    pairs.push({ path: rightPath, oldPath: leftPath, status: 'R', leftPath, rightPath });
    leftByRel.delete(leftRelative);
    rightByRel.delete(rightRelative);
  }

  for (const [relative, leftPath] of leftByRel) {
    const dest = joinDir(rightRoot, relative);
    pairs.push({ path: dest, oldPath: leftPath, status: 'D', leftPath });
  }
  for (const [, rightPath] of rightByRel) {
    pairs.push({ path: rightPath, status: 'A', rightPath });
  }

  pairs.sort((a, b) => a.path.localeCompare(b.path));
  return pairs;
}

function groupByBasename(files: Map<string, string>): Map<string, Array<[string, string]>> {
  const grouped = new Map<string, Array<[string, string]>>();
  for (const entry of files) {
    const name = basename(entry[0]);
    const list = grouped.get(name) ?? [];
    list.push(entry);
    grouped.set(name, list);
  }
  return grouped;
}
