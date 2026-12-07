import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairDirectoryFiles } from '../src/host/git/pairPaths';

test('the same path relative to each directory is one modified file', () => {
  const pairs = pairDirectoryFiles(
    ['pkg/old/src/app.ts', 'pkg/old/src/keep.ts'],
    ['vendor/new/src/app.ts', 'vendor/new/src/keep.ts'],
    'pkg/old',
    'vendor/new',
  );
  assert.deepEqual(pairs, [
    { path: 'vendor/new/src/app.ts', oldPath: 'pkg/old/src/app.ts', status: 'M', leftPath: 'pkg/old/src/app.ts', rightPath: 'vendor/new/src/app.ts' },
    { path: 'vendor/new/src/keep.ts', oldPath: 'pkg/old/src/keep.ts', status: 'M', leftPath: 'pkg/old/src/keep.ts', rightPath: 'vendor/new/src/keep.ts' },
  ]);
});

test('a shared full path has no old path', () => {
  const pairs = pairDirectoryFiles(['src/app.ts'], ['src/app.ts'], '', '');
  assert.deepEqual(pairs, [
    { path: 'src/app.ts', status: 'M', leftPath: 'src/app.ts', rightPath: 'src/app.ts' },
  ]);
});

test('a basename that is unique on each side is a rename', () => {
  const pairs = pairDirectoryFiles(
    ['left/widget.ts'],
    ['right/nested/widget.ts'],
    'left',
    'right',
  );
  assert.deepEqual(pairs, [
    { path: 'right/nested/widget.ts', oldPath: 'left/widget.ts', status: 'R', leftPath: 'left/widget.ts', rightPath: 'right/nested/widget.ts' },
  ]);
});

test('a repeated basename stays unmatched', () => {
  const pairs = pairDirectoryFiles(
    ['left/a/index.ts', 'left/b/index.ts'],
    ['right/c/index.ts'],
    'left',
    'right',
  );
  assert.deepEqual(pairs.map(pair => pair.status).sort(), ['A', 'D', 'D']);
  assert.deepEqual(pairs.find(pair => pair.status === 'A')?.path, 'right/c/index.ts');
});

test('files only on one side keep their own side', () => {
  const pairs = pairDirectoryFiles(
    ['src/only-left.ts'],
    ['dest/only-right.ts'],
    'src',
    'dest',
  );
  assert.deepEqual(pairs, [
    { path: 'dest/only-left.ts', oldPath: 'src/only-left.ts', status: 'D', leftPath: 'src/only-left.ts' },
    { path: 'dest/only-right.ts', status: 'A', rightPath: 'dest/only-right.ts' },
  ]);
});

test('files outside either directory are ignored', () => {
  const pairs = pairDirectoryFiles(
    ['src/in.ts', 'other/out.ts'],
    ['dest/in.ts', 'elsewhere/out.ts'],
    'src',
    'dest',
  );
  assert.deepEqual(pairs, [
    { path: 'dest/in.ts', oldPath: 'src/in.ts', status: 'M', leftPath: 'src/in.ts', rightPath: 'dest/in.ts' },
  ]);
});
