import * as fs from 'fs';
import * as path from 'path';

const MARKER_START = /^<{7}(?: |\r?$)/;
const MARKER_SEP = /^={7}\r?$/;
const MARKER_END = /^>{7}(?: |\r?$)/;
const MAX_SCAN_BYTES = 2 * 1024 * 1024;

/**
 * Returns true if `content` contains a real Git conflict block (`<<<<<<<` ... `=======` ... `>>>>>>>`).
 * Checking the full ordered triad avoids false positives on markdown headings or comment dividers.
 */
export function hasConflictMarkers(content: string): boolean {
  let stage: 0 | 1 | 2 = 0;
  for (const line of content.split('\n')) {
    if (stage === 0) {
      if (MARKER_START.test(line)) stage = 1;
    } else if (stage === 1) {
      if (MARKER_SEP.test(line)) stage = 2;
      else if (MARKER_START.test(line)) stage = 1;
    } else {
      if (MARKER_END.test(line)) return true;
      if (MARKER_START.test(line)) stage = 1;
    }
  }
  return false;
}

/**
 * Checks each conflicted relative path on disk and returns those that still contain Git conflict markers.
 * Files deleted on disk (e.g. delete/modify conflict resolved by deleting) or unreadable binaries are skipped.
 */
export function findFilesWithConflictMarkers(repoRoot: string, relPaths: string[]): string[] {
  const unresolved: string[] = [];
  for (const rel of relPaths) {
    const abs = path.join(repoRoot, rel);
    try {
      const stat = fs.statSync(abs);
      if (!stat.isFile() || stat.size > MAX_SCAN_BYTES) continue;
      const buf = fs.readFileSync(abs);
      if (buf.includes(0)) continue;
      if (hasConflictMarkers(buf.toString('utf8'))) unresolved.push(rel);
    } catch {
      // File may have been deleted as the conflict resolution.
    }
  }
  return unresolved;
}
