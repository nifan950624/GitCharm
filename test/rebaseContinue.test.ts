import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execSync } from 'node:child_process';
import { hasConflictMarkers, findFilesWithConflictMarkers } from '../src/host/utils/conflictMarkers.ts';
import { runGitStrict } from '../src/host/git/gitClient.ts';

describe('conflictMarkers', () => {
  it('detects standard and diff3 git conflict blocks', () => {
    assert.equal(hasConflictMarkers('<<<<<<< HEAD\nfoo\n=======\nbar\n>>>>>>> feat\n'), true);
    assert.equal(hasConflictMarkers('<<<<<<< HEAD\nfoo\n||||||| base\nold\n=======\nbar\n>>>>>>> feat\n'), true);
    assert.equal(hasConflictMarkers('<<<<<<< HEAD\r\nfoo\r\n=======\r\nbar\r\n>>>>>>> feat\r\n'), true);
  });

  it('does not false-positive on normal dividers or clean resolved files', () => {
    assert.equal(hasConflictMarkers('Heading\n=======\nbody\n'), false);
    assert.equal(hasConflictMarkers('const a = 1;\n// =======\nconst b = 2;\n'), false);
    assert.equal(hasConflictMarkers('resolved content\n'), false);
  });

  it('scans files on disk and ignores deleted files', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-markers-'));
    try {
      fs.writeFileSync(path.join(dir, 'conflict.ts'), '<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\n');
      fs.writeFileSync(path.join(dir, 'clean.ts'), 'export const ok = true;\n');
      assert.deepEqual(
        findFilesWithConflictMarkers(dir, ['conflict.ts', 'clean.ts', 'deleted.ts']),
        ['conflict.ts'],
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('runGitStrict rebase --continue', () => {
  it('rejects on unmerged stdout-only failure and succeeds once resolved and staged', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-rebase-strict-'));
    const run = (cmd: string) => execSync(cmd, { cwd: dir, stdio: 'pipe' }).toString();
    try {
      run('git init -b main');
      run('git config user.email test@example.com && git config user.name Test');
      fs.writeFileSync(path.join(dir, 'a.txt'), 'base\n');
      run('git add a.txt && git commit -m base');
      run('git checkout -b feat');
      fs.writeFileSync(path.join(dir, 'a.txt'), 'feat\n');
      run('git commit -am feat');
      run('git checkout main');
      fs.writeFileSync(path.join(dir, 'a.txt'), 'main\n');
      run('git commit -am main');
      run('git checkout feat');
      try { run('git rebase main'); } catch { /* expected conflict */ }

      // Unmerged conflict: git exits 1 with stdout only and empty stderr — must reject!
      await assert.rejects(
        () => runGitStrict(dir, ['-c', 'core.editor=true', 'rebase', '--continue'], { GIT_EDITOR: 'true' }),
        /needs merge|merge conflicts/i,
      );

      // Resolve and stage, then continue with GIT_EDITOR=true overriding any external editor.
      fs.writeFileSync(path.join(dir, 'a.txt'), 'resolved\n');
      await runGitStrict(dir, ['add', '-A', '--', 'a.txt']);
      await runGitStrict(dir, ['-c', 'core.editor=true', 'rebase', '--continue'], { GIT_EDITOR: 'true' });

      assert.equal(fs.existsSync(path.join(dir, '.git', 'rebase-merge')), false);
      assert.equal(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'resolved\n');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
