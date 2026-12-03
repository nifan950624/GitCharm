// Gongfeng's merge request changes payload includes a unified diff per file.
// Blob reads often come back empty or identical, and the diff editor then shows nothing.
// These cases are the shapes documented for /merge_request/:id/changes and /repository/compare.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

const NEW_FILE = '@@ -0,0 +1 @@\n+hello, world\n\\ No newline at end of file\n';
const UPDATE = [
  '--- a/11',
  '+++ b/11',
  '@@ -1 +1,2 @@',
  '-!update',
  '\\ No newline at end of file',
  '+!update',
  '+1111',
  '\\ No newline at end of file',
].join('\n');

let api: {
  materializeUnifiedDiff: (patch: string, base: string) => { beforeContent: string; afterContent: string } | undefined;
  decodeFileContent: (data: { encoding?: string; content?: string } | undefined) => string;
  mapGongfengChange: (file: {
    old_path?: string | null;
    new_path?: string | null;
    new_file?: boolean;
    renamed_file?: boolean;
    deleted_file?: boolean;
  }) => { path: string; oldPath?: string; status: 'added' | 'modified' | 'deleted' | 'renamed' };
};
let bundle = '';

before(async () => {
  bundle = path.join(os.tmpdir(), `gitcharm-gongfeng-diff-${process.pid}.cjs`);
  const here = path.dirname(fileURLToPath(import.meta.url));
  await esbuild.build({
    absWorkingDir: path.resolve(here, '..'),
    entryPoints: [path.resolve(here, '../src/host/pullRequests/providers/gongfengApi.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundle,
    logLevel: 'silent',
  });
  api = createRequire(import.meta.url)(bundle);
});

after(() => {
  fs.rmSync(bundle, { force: true });
});

test('a new file patch against an empty blob is the added text', () => {
  const sides = api.materializeUnifiedDiff(NEW_FILE, '');
  assert.deepEqual(sides, { beforeContent: '', afterContent: 'hello, world' });
});

test('an update patch applies onto the old blob', () => {
  const sides = api.materializeUnifiedDiff(UPDATE, '!update');
  assert.deepEqual(sides, { beforeContent: '!update', afterContent: '!update\n1111' });
});

test('an update patch reverses when the blob is already the new file', () => {
  const sides = api.materializeUnifiedDiff(UPDATE, '!update\n1111');
  assert.deepEqual(sides, { beforeContent: '!update', afterContent: '!update\n1111' });
});

test('an empty blob still shows the changed lines', () => {
  const sides = api.materializeUnifiedDiff(UPDATE, '');
  assert.ok(sides);
  assert.notEqual(sides.beforeContent, sides.afterContent);
  assert.match(sides.afterContent, /1111/);
  assert.doesNotMatch(sides.beforeContent, /1111/);
});

test('a multi-hunk patch reverses when the blob is already the new file', () => {
  const patch = [
    '@@ -1,2 +1,2 @@',
    ' line1',
    '-line2',
    '+LINE2',
    '@@ -4 +4 @@',
    '-line4',
    '+LINE4',
  ].join('\n');
  const after = 'line1\nLINE2\nline3\nLINE4\n';
  const sides = api.materializeUnifiedDiff(patch, after);
  assert.deepEqual(sides, { beforeContent: 'line1\nline2\nline3\nline4\n', afterContent: after });
});

test('a patch keeps the lines between hunks', () => {
  const patch = [
    '@@ -1,2 +1,2 @@',
    ' line1',
    '-line2',
    '+LINE2',
    '@@ -4 +4 @@',
    '-line4',
    '+LINE4',
  ].join('\n');
  const base = 'line1\nline2\nline3\nline4\n';
  const sides = api.materializeUnifiedDiff(patch, base);
  assert.deepEqual(sides, {
    beforeContent: base,
    afterContent: 'line1\nLINE2\nline3\nLINE4\n',
  });
});

test('a blob that matches neither side still shows a difference', () => {
  const sides = api.materializeUnifiedDiff(UPDATE, 'unrelated\n');
  assert.ok(sides);
  assert.notEqual(sides.beforeContent, sides.afterContent);
});

test('a patch with no hunks is ignored', () => {
  assert.equal(api.materializeUnifiedDiff('', ''), undefined);
  assert.equal(api.materializeUnifiedDiff('Binary files a/x and b/x differ\n', ''), undefined);
});

test('file content decodes base64 regardless of encoding case', () => {
  const content = Buffer.from('alpha\n', 'utf8').toString('base64');
  assert.equal(api.decodeFileContent({ encoding: 'BASE64', content }), 'alpha\n');
  assert.equal(api.decodeFileContent({ content: '' }), '');
});

test('a deleted file keeps its old path instead of /dev/null', () => {
  assert.deepEqual(api.mapGongfengChange({
    old_path: 'src/app.ts',
    new_path: '/dev/null',
    deleted_file: true,
  }), { path: 'src/app.ts', status: 'deleted' });
});

test('a deleted file is detected from /dev/null when the flag is absent', () => {
  assert.deepEqual(api.mapGongfengChange({
    old_path: 'src/gone.ts',
    new_path: '/dev/null',
  }), { path: 'src/gone.ts', status: 'deleted' });
});

test('an added file keeps its new path', () => {
  assert.deepEqual(api.mapGongfengChange({
    old_path: '/dev/null',
    new_path: 'src/new.ts',
    new_file: true,
  }), { path: 'src/new.ts', status: 'added' });
});

test('a rename keeps both paths', () => {
  assert.deepEqual(api.mapGongfengChange({
    old_path: 'src/old.ts',
    new_path: 'src/new.ts',
    renamed_file: true,
  }), { path: 'src/new.ts', oldPath: 'src/old.ts', status: 'renamed' });
});

test('an edit keeps the shared path', () => {
  assert.deepEqual(api.mapGongfengChange({
    old_path: 'src/app.ts',
    new_path: 'src/app.ts',
  }), { path: 'src/app.ts', status: 'modified' });
});
