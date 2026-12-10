import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { compileSearchExcludeMatcher, mergeExcludeConfigs } from '../src/host/utils/searchExclude.ts';

describe('compileSearchExcludeMatcher', () => {
  it('matches directory prefixes like VS Code search.exclude', () => {
    const match = compileSearchExcludeMatcher({
      '**/node_modules': true,
      dist: true,
      'packages/generated': true,
    }, { caseInsensitive: false });

    assert.equal(match('node_modules/pkg/index.js'), true);
    assert.equal(match('apps/web/node_modules/foo/bar.ts'), true);
    assert.equal(match('dist/bundle.js'), true);
    assert.equal(match('sub/dist/bundle.js'), false);
    assert.equal(match('packages/generated/types.ts'), true);
    assert.equal(match('src/index.ts'), false);
  });

  it('respects trailing slash as directory-only', () => {
    const match = compileSearchExcludeMatcher({
      'build/': true,
    }, { caseInsensitive: false });

    assert.equal(match('build/output.js'), true);
    assert.equal(match('build'), false);
  });

  it('supports wildcards, globstars, and brace expansion', () => {
    const match = compileSearchExcludeMatcher({
      '**/*.{map,min.js}': true,
      '**/{coverage,tmp}': true,
      '*.lock': true,
      'src/generated/file?.ts': true,
    }, { caseInsensitive: false });

    assert.equal(match('dist/app.js.map'), true);
    assert.equal(match('vendor/lib.min.js'), true);
    assert.equal(match('vendor/lib.js'), false);
    assert.equal(match('packages/a/coverage/lcov.info'), true);
    assert.equal(match('tmp/cache.json'), true);
    assert.equal(match('yarn.lock'), true);
    assert.equal(match('sub/yarn.lock'), false);
    assert.equal(match('src/generated/file1.ts'), true);
    assert.equal(match('src/generated/file12.ts'), false);
  });

  it('ignores entries explicitly set to false', () => {
    const match = compileSearchExcludeMatcher({
      '**/node_modules': false,
      '**/dist': true,
    }, { caseInsensitive: false });

    assert.equal(match('node_modules/a.js'), false);
    assert.equal(match('dist/a.js'), true);
  });

  it('supports sibling { when } clauses', () => {
    const existing = new Set(['src/app.ts']);
    const match = compileSearchExcludeMatcher({
      '**/*.js': { when: '$(basename).ts' },
    }, {
      caseInsensitive: false,
      siblingExists: (rel, when) => {
        const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/') + 1) : '';
        const name = rel.slice(dir.length);
        const base = name.slice(0, name.lastIndexOf('.'));
        return existing.has(dir + when.replace('$(basename)', base));
      },
    });

    assert.equal(match('src/app.js'), true);
    assert.equal(match('src/only-js.js'), false);
  });

  it('merges files.exclude and search.exclude with search.exclude taking precedence', () => {
    const merged = mergeExcludeConfigs(
      { '**/dist': true, '**/.DS_Store': true, 'docs/internal': true },
      { '**/node_modules': true, '**/dist': false },
    );
    const match = compileSearchExcludeMatcher(merged, { caseInsensitive: false });

    assert.equal(match('.DS_Store'), true);
    assert.equal(match('docs/internal/note.md'), true);
    assert.equal(match('node_modules/a/index.js'), true);
    assert.equal(match('dist/bundle.js'), false);
    assert.equal(match('src/main.ts'), false);
  });
});
